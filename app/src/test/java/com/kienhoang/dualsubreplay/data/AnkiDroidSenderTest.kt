package com.kienhoang.dualsubreplay.data

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AnkiDroidSenderTest {
    /** A pretend AnkiDroid: nothing here touches a real collection. */
    private class FakeAnki : AnkiDroidProvider {
        val deckList = mutableListOf<Pair<Long, String>>()
        val typeList = mutableListOf<AnkiNoteType>()
        val notes = mutableListOf<Pair<Long, List<String>>>()
        val moves = mutableListOf<Pair<Long, Long>>()
        val noteTags = mutableListOf<List<String>>()
        var deckCreates = 0
        var typeCreates = 0
        var refuseDecks: Exception? = null
        var failDeckCreate = false
        var failTypeCreate = false
        var failInsert = false
        var failMove = false
        private var next = 100L

        override fun decks(): List<Pair<Long, String>> = refuseDecks?.let { throw it } ?: deckList.toList()

        override fun createDeck(name: String): Long? {
            deckCreates++
            if (failDeckCreate) return null
            return (next++).also { deckList += it to name }
        }

        override fun noteTypes(): List<AnkiNoteType> = typeList.toList()

        override fun createNoteType(
            name: String,
            fields: List<String>,
            deckId: Long,
        ): Long? {
            typeCreates++
            if (failTypeCreate) return null
            return (next++).also { typeList += AnkiNoteType(it, name, fields) }
        }

        override fun styleNoteType(
            id: Long,
            template: AnkiCardTemplate,
        ) = Unit

        override fun addMedia(file: File): String? = file.name

        override fun insertNote(
            noteType: Long,
            fields: List<String>,
            tags: List<String>,
        ): Long? {
            if (failInsert) return null
            val id = next++
            noteTags += tags
            notes += id to fields
            return id
        }

        override fun moveToDeck(
            noteId: Long,
            deck: Long,
        ) {
            if (failMove) throw IllegalStateException("move refused")
            moves += noteId to deck
        }
    }

    /** A pretend media maker: the files it hands out, and the cards it was asked to finish later. */
    private class FakeMedia(
        private val files: AnkiCardFiles,
        override val sentenceLabel: String = "",
    ) : AnkiCardMedia {
        val waiting = mutableListOf<PendingCardAudio>()

        override suspend fun files(
            word: SavedWord,
            options: CardOptions,
        ) = files

        override fun awaitSentence(item: PendingCardAudio) {
            waiting += item
        }
    }

    private fun AnkiDroidSender.sendNow(
        words: List<SavedWord>,
        media: AnkiCardMedia? = null,
        options: CardOptions = CardOptions(),
    ) = runBlocking { send(words, media, options) }

    private val sentIds = mutableSetOf<String>()
    private var marks = 0

    private fun sender(
        anki: FakeAnki,
        deck: String = TRIPLE_DECK_NAME,
    ) = AnkiDroidSender(anki, { it in sentIds }, {
        marks++
        sentIds += it
    }, deck)

    private fun word(
        id: String = "1",
        meaning: String = "injured",
    ) = SavedWord(
        id = id,
        word = "Verletzten",
        reading = null,
        wordLanguage = "de",
        meaningLanguage = "en",
        meaning = meaning,
        sentence = "Er kümmert sich um die Verletzten.",
        translatedSentence = "He takes care of the injured.",
        videoId = "abcdefghijk",
        startMs = 971_000,
        endMs = 974_000,
        translated = false,
        sentenceTranslations = mapOf("fa" to "او از مجروحان مراقبت می‌کند."),
        meanings = mapOf("fa" to "مجروح شد"),
        personalNotes = "a <b> & c\nline 2",
    )

    private fun ready(anki: FakeAnki) {
        anki.deckList += 5L to TRIPLE_DECK_NAME
        anki.typeList += AnkiNoteType(7, TRIPLE_NOTE_TYPE_NAME, TRIPLE_FIELDS)
    }

    @Test
    fun aMissingDeckAndNoteTypeAreCreatedThenTheNoteIsAddedToThatDeck() {
        val anki = FakeAnki()
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiSendResult(sent = 1), result)
        assertEquals(listOf(TRIPLE_DECK_NAME), anki.deckList.map { it.second })
        assertEquals(listOf(TRIPLE_NOTE_TYPE_NAME to TRIPLE_FIELDS), anki.typeList.map { it.name to it.fields })
        assertEquals(anki.deckList.single().first, anki.moves.single().second)
        assertEquals(1, marks)
    }

    @Test
    fun withSubdecksOffEveryCardStaysInTheOneDeckWhateverItsPracticeDeckOrLanguage() {
        val anki = FakeAnki().also(::ready)
        val result = sender(anki).sendNow(listOf(word("1"), word("2").copy(deck = "Anime N3", wordLanguage = "es")))
        assertEquals(AnkiSendResult(sent = 2), result)
        assertEquals(listOf(TRIPLE_DECK_NAME), anki.deckList.map { it.second })
        assertEquals(listOf(5L, 5L), anki.moves.map { it.second })
        assertEquals(0, anki.deckCreates)
    }

    @Test
    fun withSubdecksOnCardsGoToSubdecksOfTheTripleDeckPerPracticeDeckOrLanguageNeverTheUpstreamParent() {
        val anki = FakeAnki().also(::ready)
        val words =
            listOf(
                word("1"),
                word("2"),
                word("3").copy(wordLanguage = "es"),
                word("4").copy(deck = "Anime::  N3"),
            )
        val result = sender(anki).sendNow(words, options = CardOptions(subdecks = true))
        assertEquals(AnkiSendResult(sent = 4), result)
        val idOf = anki.deckList.associate { it.second to it.first }
        assertEquals(
            setOf(TRIPLE_DECK_NAME, "$TRIPLE_DECK_NAME::German", "$TRIPLE_DECK_NAME::Spanish", "$TRIPLE_DECK_NAME::Anime N3"),
            idOf.keys,
        )
        assertEquals(
            listOf(
                "$TRIPLE_DECK_NAME::German",
                "$TRIPLE_DECK_NAME::German",
                "$TRIPLE_DECK_NAME::Spanish",
                "$TRIPLE_DECK_NAME::Anime N3",
            ).map(idOf::getValue),
            anki.moves.map { it.second },
        )
        // A subdeck is made once per send, and the parent deck that was there keeps its id and name.
        assertEquals(3, anki.deckCreates)
        assertEquals(5L, idOf.getValue(TRIPLE_DECK_NAME))
    }

    @Test
    fun anExistingSubdeckIsFoundIgnoringCaseAndAWordAlreadySentIsNotSentAgain() {
        val anki = FakeAnki().also(::ready)
        anki.deckList += 6L to "triplesub replay::GERMAN"
        val send = sender(anki)
        val options = CardOptions(subdecks = true)
        assertEquals(AnkiSendResult(sent = 1), send.sendNow(listOf(word()), options = options))
        assertEquals(listOf(6L), anki.moves.map { it.second })
        assertEquals(0, anki.deckCreates)
        // Turning the switch off and on again does not duplicate the card.
        assertEquals(AnkiSendResult(skipped = 1), send.sendNow(listOf(word())))
        assertEquals(AnkiSendResult(skipped = 1), send.sendNow(listOf(word()), options = options))
        assertEquals(1, anki.notes.size)
    }

    @Test
    fun subdecksChangeOnlyTheDeckNotTheNoteTypeOrTheFields() {
        val flat = FakeAnki().also(::ready)
        sender(flat).sendNow(listOf(word().copy(deck = "Anime N3", sourceTitle = "Learn German")))
        sentIds.clear()
        val split = FakeAnki().also(::ready)
        sender(split).sendNow(listOf(word().copy(deck = "Anime N3", sourceTitle = "Learn German")), options = CardOptions(subdecks = true))
        assertEquals(flat.notes.map { it.second }, split.notes.map { it.second })
        assertEquals(flat.noteTags, split.noteTags)
        assertEquals(0, split.typeCreates)
        assertEquals(listOf(TRIPLE_NOTE_TYPE_NAME), split.typeList.map { it.name })
    }

    @Test
    fun aSubdeckAnkiDroidWillNotMakeStopsTheSendWithTheDeckProblemAndLeavesEarlierCardsSent() {
        val anki = FakeAnki().also(::ready)
        anki.deckList += 6L to "$TRIPLE_DECK_NAME::German"
        anki.failDeckCreate = true
        val words = listOf(word("1"), word("2").copy(wordLanguage = "es"))
        val result = sender(anki).sendNow(words, options = CardOptions(subdecks = true))
        assertEquals(AnkiSendResult(sent = 1, problem = AnkiProblem.DECK_FAILED), result)
        assertEquals(setOf("1"), sentIds)
    }

    @Test
    fun theSourceTitleGoesIntoItsOwnFieldAndTheVideoBecomesATag() {
        val anki = FakeAnki().also(::ready)
        sender(anki).sendNow(listOf(word().copy(sourceTitle = "Learn <German> & more")))
        val fields = anki.notes.single().second
        assertEquals(TRIPLE_FIELDS.size, fields.size)
        assertEquals("Learn &lt;German&gt; &amp; more", fields[TRIPLE_FIELDS.indexOf("Source Title")])
        assertEquals(listOf(ANKI_TAG, "yt_abcdefghijk"), anki.noteTags.single())
    }

    @Test
    fun aWordWithoutATitleLeavesTheFieldEmpty() {
        val anki = FakeAnki().also(::ready)
        sender(anki).sendNow(listOf(word()))
        assertEquals("", anki.notes.single().second[TRIPLE_FIELDS.indexOf("Source Title")])
    }

    @Test
    fun existingV3AndV4TypesAreLeftAloneWhenV5IsCreated() {
        val anki = FakeAnki()
        anki.deckList += 5L to TRIPLE_DECK_NAME
        anki.typeList += AnkiNoteType(7, TRIPLE_V3_NOTE_TYPE_NAME, TRIPLE_V3_FIELDS)
        anki.typeList += AnkiNoteType(8, TRIPLE_V4_NOTE_TYPE_NAME, TRIPLE_V4_FIELDS)
        assertEquals(AnkiSendResult(sent = 1), sender(anki).sendNow(listOf(word())))
        assertEquals(1, anki.typeCreates)
        assertEquals(AnkiNoteType(7, TRIPLE_V3_NOTE_TYPE_NAME, TRIPLE_V3_FIELDS), anki.typeList[0])
        assertEquals(AnkiNoteType(8, TRIPLE_V4_NOTE_TYPE_NAME, TRIPLE_V4_FIELDS), anki.typeList[1])
        assertEquals(TRIPLE_NOTE_TYPE_NAME, anki.typeList.last().name)
    }

    @Test
    fun soundsAndThePictureGoIntoTheV5FieldsAndSourceKeepsTheLink() {
        val anki = FakeAnki().also(::ready)
        val media = FakeMedia(AnkiCardFiles(File("w.m4a"), File("s.m4a"), File("p.jpg")))
        val result = sender(anki).sendNow(listOf(word()), media, CardOptions(CardPlace.FRONT, CardPlace.BACK, CardPlace.BACK))
        assertEquals(AnkiSendResult(sent = 1), result)
        val byName = TRIPLE_FIELDS.zip(anki.notes.single().second).toMap()
        assertEquals("[sound:w.m4a]", byName["Word audio"])
        assertEquals("[sound:s.m4a]", byName["Sentence audio"])
        assertTrue(byName.getValue("Source").startsWith("<img src=\"p.jpg\""))
        assertTrue(byName.getValue("Source").contains("youtube.com/watch"))
        assertTrue(media.waiting.isEmpty())
    }

    @Test
    fun readAloudSoundsAndTheSentenceLabelGoIntoTheV5FieldsAndTheCardStaysInTheOneTripleSubDeck() {
        val anki = FakeAnki().also(::ready)
        val files = AnkiCardFiles(sentence = File("s.m4a"), meanings = listOf(File("m1.mp3"), File("m2.mp3")), translation = File("t.mp3"))
        val media = FakeMedia(files, sentenceLabel = "Sentence from the video")
        val result = sender(anki).sendNow(listOf(word()), media, CardOptions(CardPlace.FRONT, CardPlace.BACK))
        assertEquals(AnkiSendResult(sent = 1), result)
        val byName = TRIPLE_FIELDS.zip(anki.notes.single().second).toMap()
        assertTrue(byName.getValue("Subtitle 1").endsWith("[sound:m1.mp3][sound:m2.mp3]"))
        assertTrue(byName.getValue("Translation").endsWith("[sound:t.mp3]"))
        assertTrue(byName.getValue("Sentence audio").contains("Sentence from the video"))
        assertTrue(byName.getValue("Sentence audio").endsWith("[sound:s.m4a]"))
        // Upstream's per-language subdecks are deferred (owner decision 2026-11-18): no deck is made, the card goes to deck 5.
        assertEquals(listOf(TRIPLE_DECK_NAME), anki.deckList.map { it.second })
        assertEquals(5L, anki.moves.single().second)
    }

    @Test
    fun aCardSentBeforeItsSentenceClipWaitsForItInTheSentenceAudioField() {
        val anki = FakeAnki().also(::ready)
        val media = FakeMedia(AnkiCardFiles(word = File("w.m4a")))
        val result = sender(anki).sendNow(listOf(word()), media, CardOptions(CardPlace.FRONT, CardPlace.BACK))
        assertEquals(AnkiSendResult(sent = 1, waiting = 1), result)
        assertEquals(ANKI_SENTENCE_AUDIO_FIELD, media.waiting.single().field)
    }

    @Test
    fun anExistingDeckAndNoteTypeAreReusedNotDuplicated() {
        val anki = FakeAnki().also(::ready)
        assertEquals(AnkiSendResult(sent = 1), sender(anki).sendNow(listOf(word())))
        assertEquals(0, anki.deckCreates)
        assertEquals(0, anki.typeCreates)
        assertEquals(5L, anki.moves.single().second)
        assertEquals(1, anki.notes.size)
    }

    @Test
    fun aSameNameNoteTypeWithOtherFieldsStopsSafelyWithoutCreatingAnotherOrSending() {
        val anki = FakeAnki()
        anki.deckList += 5L to TRIPLE_DECK_NAME
        anki.typeList += AnkiNoteType(7, TRIPLE_NOTE_TYPE_NAME, listOf("Front", "Back"))
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiProblem.NOTE_TYPE_CONFLICT, result.problem)
        assertEquals(0, result.sent)
        assertEquals(0, anki.typeCreates)
        assertTrue(anki.notes.isEmpty())
        assertEquals(0, marks)
        assertEquals(listOf("Front", "Back"), anki.typeList.single().fields)
    }

    @Test
    fun aCompatibleTypeIsUsedEvenWhenAnotherSameNameTypeExists() {
        val anki = FakeAnki().also(::ready)
        anki.typeList += AnkiNoteType(8, TRIPLE_NOTE_TYPE_NAME, listOf("Front", "Back"))
        assertEquals(AnkiSendResult(sent = 1), sender(anki).sendNow(listOf(word())))
        assertEquals(0, anki.typeCreates)
    }

    @Test
    fun aRefusedProviderNamesTheDeckStepAndSendsNothing() {
        val anki = FakeAnki().apply { refuseDecks = SecurityException("secret: Verletzten") }
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiProblem.DECK_FAILED, result.problem)
        assertEquals("SecurityException", result.detail)
        assertTrue(anki.notes.isEmpty())
        assertEquals(0, marks)
    }

    @Test
    fun aFailedDeckCreationInsertsNothing() {
        val anki = FakeAnki().apply { failDeckCreate = true }
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiProblem.DECK_FAILED, result.problem)
        assertEquals(0, anki.typeCreates)
        assertTrue(anki.notes.isEmpty())
        assertEquals(0, marks)
    }

    @Test
    fun aFailedNoteTypeCreationInsertsNothing() {
        val anki = FakeAnki().apply { failTypeCreate = true }
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiProblem.NOTE_TYPE_FAILED, result.problem)
        assertTrue(anki.notes.isEmpty())
        assertEquals(0, marks)
    }

    @Test
    fun aFailedInsertionDoesNotMarkTheWordSent() {
        val anki = FakeAnki().also(::ready).apply { failInsert = true }
        val result = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiProblem.INSERT_FAILED, result.problem)
        assertEquals(0, marks)
        assertTrue(sentIds.isEmpty())
    }

    @Test
    fun aCardAnkiDroidWillNotMoveIsStillSentOnceAndTheDeckProblemIsReported() {
        val anki = FakeAnki().also(::ready).apply { failMove = true }
        val result = sender(anki).sendNow(listOf(word("1"), word("2")))
        assertEquals(AnkiSendResult(sent = 2, problem = AnkiProblem.WRONG_DECK), result)
        assertEquals(2, marks)
        assertEquals(2, anki.notes.size)
        val again = sender(anki).sendNow(listOf(word("1"), word("2")))
        assertEquals(AnkiSendResult(skipped = 2), again)
        assertEquals(2, anki.notes.size)
    }

    @Test
    fun theNoteIdAnkiDroidGivesBackIsTheConfirmationSoNoSecondLookIsNeeded() {
        val anki = FakeAnki().also(::ready)
        assertEquals(AnkiSendResult(sent = 1), sender(anki).sendNow(listOf(word())))
        assertEquals(1, marks)
    }

    @Test
    fun aSuccessfulInsertionMarksEachWordSentExactlyOnce() {
        val anki = FakeAnki().also(::ready)
        val result = sender(anki).sendNow(listOf(word("1"), word("2"), word("1")))
        assertEquals(AnkiSendResult(sent = 2), result)
        assertEquals(2, marks)
        assertEquals(setOf("1", "2"), sentIds)
    }

    @Test
    fun sendingAgainAddsNoSecondNote() {
        val anki = FakeAnki()
        sender(anki).sendNow(listOf(word()))
        val again = sender(anki).sendNow(listOf(word()))
        assertEquals(AnkiSendResult(skipped = 1), again)
        assertEquals(1, anki.notes.size)
        assertEquals(1, anki.deckList.size)
        assertEquals(1, anki.typeList.size)
    }

    @Test
    fun aDeckTheUserChoseIsUsedAndTheDefaultDeckIsNotMade() {
        val anki = FakeAnki().apply { deckList += 9L to "My deck" }
        assertEquals(AnkiSendResult(sent = 1), sender(anki, "My deck").sendNow(listOf(word())))
        assertEquals(9L, anki.moves.single().second)
        assertEquals(0, anki.deckCreates)
        assertFalse(anki.deckList.any { it.second == TRIPLE_DECK_NAME })
    }

    @Test
    fun theNoteHasTheNineFieldsInOrderWithPersianAndEscapedText() {
        val anki = FakeAnki().also(::ready)
        sender(anki).sendNow(listOf(word()))
        val fields = anki.notes.single().second
        assertEquals(TRIPLE_FIELDS.size, fields.size)
        assertEquals(tripleNoteFields(word()), fields)
        val byName = TRIPLE_FIELDS.zip(fields).toMap()
        assertEquals("injured", byName["Subtitle 1"])
        assertEquals("مجروح شد", byName["Subtitle 2"])
        assertEquals("a &lt;b&gt; &amp; c<br>line 2", byName["Text"])
        assertTrue(byName.getValue("Translation").contains("او از مجروحان مراقبت می‌کند."))
        assertTrue(byName.getValue("Sentence").contains("<b>Verletzten</b>"))
    }

    @Test
    fun theOlderDualSubDeckAndNoteTypeAreLeftAsTheyWere() {
        val legacyType = AnkiNoteType(3, ANKI_NOTE_TYPE_NAME, ANKI_FIELDS)
        val anki =
            FakeAnki().apply {
                deckList += 2L to ANKI_DECK_NAME
                typeList += legacyType
            }
        sender(anki).sendNow(listOf(word()))
        assertTrue(anki.deckList.contains(2L to ANKI_DECK_NAME))
        assertEquals(legacyType, anki.typeList.first())
        assertTrue(anki.notes.none { it.first == 3L })
        assertTrue(anki.moves.none { it.second == 2L })
    }

    @Test
    fun aRetryAfterAPartialFailureReusesTheDeckAndCreatesTheRestOnce() {
        val anki = FakeAnki().apply { failTypeCreate = true }
        assertEquals(AnkiProblem.NOTE_TYPE_FAILED, sender(anki).sendNow(listOf(word())).problem)
        assertEquals(1, anki.deckList.size)
        anki.failTypeCreate = false
        assertEquals(AnkiSendResult(sent = 1), sender(anki).sendNow(listOf(word())))
        assertEquals(1, anki.deckList.count { it.second == TRIPLE_DECK_NAME })
        assertEquals(1, anki.typeList.size)
        assertEquals(1, anki.notes.size)
        assertEquals(1, marks)
    }

    @Test
    fun aFailureMidwayKeepsWhatWasSentAndReportsTheStep() {
        val anki = FakeAnki().also(::ready)
        val first = sender(anki).sendNow(listOf(word("1")))
        anki.failInsert = true
        val second = sender(anki).sendNow(listOf(word("1"), word("2")))
        assertEquals(1, first.sent)
        assertEquals(AnkiSendResult(sent = 0, skipped = 1, problem = AnkiProblem.INSERT_FAILED), second)
        assertNull(second.detail)
    }
}
