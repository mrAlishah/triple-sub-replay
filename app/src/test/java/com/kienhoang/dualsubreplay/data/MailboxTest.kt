package com.kienhoang.dualsubreplay.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class MailboxTest {
    private val day = 24L * 60 * 60 * 1000
    private val christmas = REMOTE_ID_PREFIX + "christmas-2026"

    private val everyMessage = AppMessage.entries.toSet()

    @Test
    fun thePlayBuildNeverShowsTheTesterInvite() {
        assertEquals(emptyList<AppMessage>(), messagesForBuild(listOf(AppMessage.PLAY_TESTERS), playBuild = true, allowed = everyMessage))
        assertEquals(
            listOf(AppMessage.PLAY_TESTERS),
            messagesForBuild(listOf(AppMessage.PLAY_TESTERS), playBuild = false, allowed = everyMessage),
        )
    }

    @Test
    fun theForkShowsEveryUpstreamMessageOnTheGitHubBuild() {
        assertEquals(AppMessage.entries.toSet(), FORK_MAILBOX_MESSAGES)
        assertEquals(AppMessage.entries.toList(), messagesForBuild(AppMessage.entries, playBuild = false))
        assertEquals(emptyList<AppMessage>(), messagesForBuild(AppMessage.entries, playBuild = true))
    }

    @Test
    fun theForkNeverAsksForTheSignedMessagesFileWhateverTheSetting() {
        assertFalse(FORK_SIGNED_MESSAGES_REQUESTED)
        assertFalse(signedMessagesRequested(messagesFromUs = true))
        assertFalse(signedMessagesRequested(messagesFromUs = false))
        // The policy only narrows upstream's rule: where it allows the request, Messages from us still decides.
        assertTrue(signedMessagesRequested(messagesFromUs = true, forkRequestsThem = true))
        assertFalse(signedMessagesRequested(messagesFromUs = false, forkRequestsThem = true))
    }

    @Test
    fun theHourlyCheckAsksForTheSignedFileOnlyBehindThatPolicy() {
        val source = File("src/main/java/com/kienhoang/dualsubreplay/update/RemoteSwitchFetcher.kt").readText()
        val gate = source.indexOf("signedMessagesRequested(")
        val request = source.indexOf("fetch(REMOTE_MESSAGES_URL")
        assertTrue("the gate must exist", gate >= 0)
        assertTrue("the signed file is fetched", request >= 0)
        assertTrue("and in one place only", source.indexOf("fetch(REMOTE_MESSAGES_URL", request + 1) < 0)
        assertTrue("the gate comes before the request", gate in 0 until request)
        // The saved messages are still applied at start: without them the mailbox would not even show the built-in ones.
        assertTrue("applyMessages(preferences.getString(MESSAGES_JSON_KEY, null))" in source)
    }

    @Test
    fun aListedMessageIsUnreadUntilTheMailboxIsOpened() {
        val ids = messagesForBuild(AppMessage.entries, playBuild = false).map { it.id }
        val entries = updatedMailbox(emptyList(), ids, emptySet(), nowMs = 10 * day)
        assertEquals(ids.toSet(), entries.map { it.id }.toSet())
        assertTrue(Mailbox(entries, unreadIds = ids.toSet()).hasNew)
        assertFalse(Mailbox(entries, unreadIds = emptySet()).hasNew)
    }

    @Test
    fun theTesterMessageLinksToUpstreamsDiscussionNotTheForks() {
        assertEquals("https://github.com/hoangkien1703/dual-sub-replay/discussions/259", PLAY_TEST_DISCUSSION_URL)
    }

    @Test
    fun withMessagesFromUsOffNothingNewArrivesAndNothingCountsAsNew() {
        val saved = listOf(MailboxEntry("play_testers", 1 * day))
        // Off, the mailbox is updated with nothing on offer: what is there stays, nothing arrives.
        assertEquals(saved, updatedMailbox(saved, emptyList(), emptySet(), nowMs = 5 * day))
        val unread = Mailbox(saved, setOf("play_testers"))
        assertEquals(1, unread.newCount)
        assertEquals(0, unread.copy(muted = true).newCount)
        assertFalse(unread.copy(muted = true).hasNew)
    }

    @Test
    fun aQuietMessageIsUnreadInTheInboxButPutsNoNumberOrDotOutside() {
        val quiet = REMOTE_ID_PREFIX + "news"
        val signed = RemoteMessage(id = "news", title = mapOf("en" to "News"), body = mapOf("en" to "Hi"), quiet = true)
        val entries = listOf(MailboxEntry(quiet, 2 * day), MailboxEntry("play_testers", 1 * day))
        val mailbox = Mailbox(entries, setOf(quiet), mapOf(quiet to signed))
        assertTrue(quiet in mailbox.unreadIds)
        assertEquals(0, mailbox.newCount)
        assertFalse(mailbox.hasNew)
        assertEquals(1, mailbox.copy(unreadIds = setOf(quiet, "play_testers")).newCount)
    }

    @Test
    fun savedEntriesRoundTripAndBrokenOnesAreDropped() {
        val entries = listOf(MailboxEntry("play_testers", 1234L), MailboxEntry(christmas, 99L))
        assertEquals(entries, decodeMailbox(encodeMailbox(entries)))
        assertEquals(
            listOf(MailboxEntry("play_testers", 1234L)),
            decodeMailbox("play_testers@1234;play_testers@99;broken;x y@5;other@x"),
        )
        assertEquals(emptyList<MailboxEntry>(), decodeMailbox(null))
    }

    @Test
    fun aNewMessageArrivesNowAndAListedOneKeepsItsTime() {
        val arrived = updatedMailbox(emptyList(), listOf("play_testers"), emptySet(), nowMs = 10 * day)
        assertEquals(listOf(MailboxEntry("play_testers", 10 * day)), arrived)
        assertEquals(arrived, updatedMailbox(arrived, listOf("play_testers"), emptySet(), nowMs = 20 * day))
    }

    @Test
    fun newestComesFirst() {
        val saved = listOf(MailboxEntry("play_testers", 1 * day))
        val mailbox = updatedMailbox(saved, listOf(christmas, "play_testers"), emptySet(), nowMs = 5 * day)
        assertEquals(listOf(christmas, "play_testers"), mailbox.map { it.id })
    }

    @Test
    fun anUnlistedBuiltInMessageStaysForHalfAYearAfterItArrived() {
        val saved = listOf(MailboxEntry("play_testers", 0L))
        assertEquals(saved, updatedMailbox(saved, emptyList(), emptySet(), nowMs = 179 * day))
        assertEquals(emptyList<MailboxEntry>(), updatedMailbox(saved, emptyList(), emptySet(), nowMs = 180 * day))
    }

    @Test
    fun aLetterStaysSixMonthsAfterItsArrivalDaysWhileItsTextIsKept() {
        val saved = listOf(MailboxEntry(christmas, 0L))
        val known: (String) -> Boolean = { it == christmas }
        assertEquals(saved, updatedMailbox(saved, emptyList(), emptySet(), nowMs = 179 * day, hasText = known))
        assertEquals(emptyList<MailboxEntry>(), updatedMailbox(saved, emptyList(), emptySet(), nowMs = 180 * day, hasText = known))
        assertEquals(emptyList<MailboxEntry>(), updatedMailbox(saved, emptyList(), emptySet(), nowMs = 8 * day))
    }

    @Test
    fun aDeletedMessageNeverComesBackWhileItIsStillSent() {
        val saved = listOf(MailboxEntry("play_testers", 0L))
        val mailbox = updatedMailbox(saved, listOf("play_testers", christmas), setOf("play_testers", christmas), nowMs = day)
        assertEquals(emptyList<MailboxEntry>(), mailbox)
    }

    @Test
    fun deletionsAreForgottenAfterMoreThanAYear() {
        val deleted = listOf(MailboxEntry(christmas, 0L))
        assertEquals(deleted, keptDeleted(deleted, nowMs = 399 * day))
        assertEquals(emptyList<MailboxEntry>(), keptDeleted(deleted, nowMs = 400 * day))
    }

    @Test
    fun theOldMailboxCountsWhatArrivedBeforeItWasLastOpenedAsRead() {
        val entries = listOf(MailboxEntry("play_testers", 100L), MailboxEntry(christmas, 300L))
        assertEquals(setOf("play_testers"), migratedReadIds(entries, lastOpenedMs = 200L))
        assertEquals(emptySet<String>(), migratedReadIds(entries, lastOpenedMs = 0L))
    }

    @Test
    fun theNewCountOnlyCountsMessagesStillInTheMailbox() {
        val mailbox = Mailbox(listOf(MailboxEntry("play_testers", 1L), MailboxEntry(christmas, 2L)), setOf(christmas, "gone"))
        assertEquals(1, mailbox.newCount)
        assertTrue(mailbox.hasNew)
        assertFalse(Mailbox(mailbox.entries, emptySet()).hasNew)
    }

    @Test
    fun trashIsKeptOutOfTheInboxAndTheNewCount() {
        val entries = listOf(MailboxEntry(christmas, 2 * day), MailboxEntry("play_testers", 1 * day))
        val mailbox = Mailbox(entries, setOf(christmas, "play_testers"), trashedAtMs = mapOf(christmas to 3 * day))
        assertEquals(listOf("play_testers"), mailbox.inbox.map { it.id })
        assertEquals(listOf(christmas), mailbox.trash.map { it.id })
        assertEquals(1, mailbox.newCount)
    }

    @Test
    fun trashShowsTheMostRecentlyDeletedFirst() {
        val entries = listOf(MailboxEntry(christmas, 2 * day), MailboxEntry("play_testers", 1 * day))
        val mailbox = Mailbox(entries, trashedAtMs = mapOf(christmas to 3 * day, "play_testers" to 4 * day))
        assertEquals(listOf("play_testers", christmas), mailbox.trash.map { it.id })
        assertEquals(emptyList<MailboxEntry>(), mailbox.inbox)
    }

    @Test
    fun aMessageStaysInTrashForAWeekThenGoesForGood() {
        val trash = listOf(MailboxEntry(christmas, 0L))
        val ids = setOf(christmas)
        assertEquals(trash, keptTrash(trash, ids, nowMs = 7 * day - 1))
        assertEquals(emptyList<MailboxEntry>(), keptTrash(trash, ids, nowMs = 7 * day))
    }

    @Test
    fun trashOnlyKeepsMessagesStillInTheMailbox() {
        val trash = listOf(MailboxEntry(christmas, 0L), MailboxEntry("play_testers", 0L))
        assertEquals(listOf(MailboxEntry("play_testers", 0L)), keptTrash(trash, setOf("play_testers"), nowMs = day))
    }

    @Test
    fun onceTheInboxWasOpenUnreadMessagesStayBoldButAreNoLongerNew() {
        val entries = listOf(MailboxEntry(christmas, 2 * day), MailboxEntry("play_testers", 1 * day))
        val opened = Mailbox(entries, setOf(christmas, "play_testers"), seenIds = setOf(christmas, "play_testers"))
        assertEquals(0, opened.newCount)
        assertFalse(opened.hasNew)
        // Still unread inside the inbox, so the rows stay bold and Mark all as read has work to do.
        assertEquals(listOf(christmas, "play_testers"), opened.unreadInInbox.map { it.id })
        // A message that arrives later is new until the inbox is opened again.
        val later = MailboxEntry(REMOTE_ID_PREFIX + "new-year", 3 * day)
        val arrived = opened.copy(entries = listOf(later) + entries, unreadIds = opened.unreadIds + later.id)
        assertEquals(1, arrived.newCount)
        assertTrue(arrived.hasNew)
    }

    @Test
    fun markAllAsReadLeavesTrashAlone() {
        val entries = listOf(MailboxEntry(christmas, 2 * day), MailboxEntry("play_testers", 1 * day))
        val mailbox = Mailbox(entries, setOf(christmas, "play_testers"), trashedAtMs = mapOf(christmas to 3 * day))
        assertEquals(listOf("play_testers"), mailbox.unreadInInbox.map { it.id })
    }
}
