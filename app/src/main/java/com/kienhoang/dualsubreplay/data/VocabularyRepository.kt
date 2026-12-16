package com.kienhoang.dualsubreplay.data

import android.app.job.JobScheduler
import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Separate from preferences: resetting appearance/settings never erases learning history.
 *
 * Each word row keeps `updated_at` (ms, 0 = saved before change times were kept) and every removed word leaves a
 * `deleted_words` record, so a later account sync can tell the newer copy apart and keep a deleted word deleted
 * (docs/specs/2026-12-07-saved-words-sync-prep.md).
 */
internal class VocabularyRepository internal constructor(
    context: Context,
    databaseName: String = "vocabulary.db",
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val database =
        object : SQLiteOpenHelper(context, databaseName, null, VOCABULARY_DB_VERSION) {
            override fun onCreate(db: SQLiteDatabase) {
                db.execSQL("CREATE TABLE words (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT 0)")
                db.execSQL(CREATE_DELETED_WORDS)
            }

            override fun onUpgrade(
                db: SQLiteDatabase,
                oldVersion: Int,
                newVersion: Int,
            ) {
                if (oldVersion < 2) {
                    db.execSQL("ALTER TABLE words ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0")
                    db.execSQL(CREATE_DELETED_WORDS)
                }
            }
        }
    private val mutex = Mutex()
    private val _words = MutableStateFlow<List<SavedWord>>(emptyList())
    val words = _words.asStateFlow()
    private val _malformedRecords = MutableStateFlow(0)

    /** How many stored records could not be read and were skipped (kept in storage); the UI words the warning. */
    val malformedRecords = _malformedRecords.asStateFlow()

    internal fun close() = database.close()

    suspend fun refresh() = withContext(Dispatchers.IO) { mutex.withLock { publish() } }

    private fun getById(id: String): SavedWord? =
        database.readableDatabase
            .query(
                "words",
                arrayOf("payload"),
                "id = ?",
                arrayOf(id),
                null,
                null,
                null,
            ).use { cursor ->
                if (cursor.moveToNext()) {
                    runCatching { decodeWord(JSONObject(cursor.getString(0))) }.getOrNull()
                } else {
                    null
                }
            }

    private fun readAll(): List<SavedWord> {
        val list = mutableListOf<SavedWord>()
        var malformedCount = 0
        database.readableDatabase
            .query(
                "words",
                arrayOf("payload"),
                null,
                null,
                null,
                null,
                "rowid DESC",
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val payload = cursor.getString(0)
                    try {
                        list.add(decodeWord(JSONObject(payload)))
                    } catch (_: Exception) {
                        malformedCount++
                    }
                }
            }
        _malformedRecords.value = malformedCount
        return list
    }

    private fun publish() {
        _words.value = readAll()
    }

    suspend fun save(word: SavedWord): SavedWord =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val old = getById(word.id)
                val updated =
                    if (old == null) {
                        word.copy(meanings = word.meanings.filterValues { it.isNotBlank() })
                    } else {
                        mergeResaved(old, word)
                    }
                if (old == null) {
                    val rowId =
                        database.writableDatabase.insert(
                            "words",
                            null,
                            ContentValues().apply {
                                put("id", updated.id)
                                put("payload", encodeWord(updated).toString())
                                put("updated_at", now())
                            },
                        )
                    check(rowId != -1L) { "Could not save word" }
                    forgetDeletion(updated.id)
                } else {
                    val rows =
                        database.writableDatabase.update(
                            "words",
                            ContentValues().apply {
                                put("payload", encodeWord(updated).toString())
                                put("updated_at", now())
                            },
                            "id = ?",
                            arrayOf(updated.id),
                        )
                    check(rows > 0) { "Could not update word" }
                }
                publish()
                updated
            }
        }

    suspend fun update(
        id: String,
        change: (SavedWord) -> SavedWord,
    ): SavedWord? =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val old = getById(id) ?: return@withLock null
                val updated = change(old)
                val rows =
                    database.writableDatabase.update(
                        "words",
                        ContentValues().apply {
                            put("payload", encodeWord(updated).toString())
                            put("updated_at", now())
                        },
                        "id = ?",
                        arrayOf(id),
                    )
                check(rows > 0) { "Could not update word" }
                publish()
                updated
            }
        }

    /** Gives every word of [videoId] the source [title] in one transaction; other videos' words and all other fields stay. */
    suspend fun retitleVideo(
        videoId: String,
        title: String?,
    ): Int = updateWhere({ it.videoId == videoId && it.sourceTitle != title }) { it.copy(sourceTitle = title) }

    /** Changes every word [matches] picks in one transaction (moving words between decks), publishing once. */
    suspend fun updateWhere(
        matches: (SavedWord) -> Boolean,
        change: (SavedWord) -> SavedWord,
    ): Int =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val db = database.writableDatabase
                var changed = 0
                db.beginTransaction()
                try {
                    val changedAt = now()
                    readAll().filter(matches).forEach { old ->
                        val values =
                            ContentValues().apply {
                                put("payload", encodeWord(change(old)).toString())
                                put("updated_at", changedAt)
                            }
                        check(db.update("words", values, "id = ?", arrayOf(old.id)) == 1) { "Could not update word" }
                        changed++
                    }
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                publish()
                changed
            }
        }

    suspend fun remove(id: String) =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val db = database.writableDatabase
                db.beginTransaction()
                try {
                    if (db.delete("words", "id = ?", arrayOf(id)) > 0) {
                        db.insertWithOnConflict(
                            "deleted_words",
                            null,
                            ContentValues().apply {
                                put("id", id)
                                put("deleted_at", now())
                            },
                            SQLiteDatabase.CONFLICT_REPLACE,
                        )
                    }
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                publish()
            }
        }

    /** Import is atomic, cancellable, and publishes once, after commit. */
    suspend fun importWords(
        words: List<SavedWord>,
        replace: Boolean,
        preserveReviewHistory: Boolean = false,
    ): Int =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val db = database.writableDatabase
                var changed = 0
                val changedAt = now()
                db.beginTransaction()
                try {
                    words.forEach { word ->
                        currentCoroutineContext().ensureActive()
                        validateTransferWord(word)
                        val existing = getById(word.id)
                        if (existing == null) {
                            db.insertOrThrow(
                                "words",
                                null,
                                ContentValues().apply {
                                    put("id", word.id)
                                    put("payload", encodeWord(word).toString())
                                    put("updated_at", changedAt)
                                },
                            )
                            forgetDeletion(word.id)
                            changed++
                        } else if (replace) {
                            // A file without notes (an older backup, or a TSV with no desc column) must not erase the saved ones.
                            val kept = keepSavedNotes(word, existing)
                            val replacement =
                                if (preserveReviewHistory) {
                                    kept.copy(
                                        dueAt = existing.dueAt,
                                        intervalMs = existing.intervalMs,
                                        fsrsStability = existing.fsrsStability,
                                        fsrsDifficulty = existing.fsrsDifficulty,
                                        fsrsReps = existing.fsrsReps,
                                        fsrsLapses = existing.fsrsLapses,
                                        fsrsLastReviewAt = existing.fsrsLastReviewAt,
                                    )
                                } else {
                                    kept
                                }
                            check(
                                db.update(
                                    "words",
                                    ContentValues().apply {
                                        put("payload", encodeWord(replacement).toString())
                                        put("updated_at", changedAt)
                                    },
                                    "id = ?",
                                    arrayOf(word.id),
                                ) == 1,
                            )
                            changed++
                        }
                    }
                    currentCoroutineContext().ensureActive()
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                publish()
                changed
            }
        }

    /** A word saved again after it was removed is no longer deleted. */
    private fun forgetDeletion(id: String) {
        database.writableDatabase.delete("deleted_words", "id = ?", arrayOf(id))
    }

    /** When each saved word last changed (ms; 0 = before change times were kept). For sync and its tests. */
    internal suspend fun changeTimes(): Map<String, Long> =
        withContext(Dispatchers.IO) {
            mutex.withLock { readTimes("SELECT id, updated_at FROM words") }
        }

    /** When each removed word was removed (ms). For sync and its tests. */
    internal suspend fun deletions(): Map<String, Long> =
        withContext(Dispatchers.IO) {
            mutex.withLock { readTimes("SELECT id, deleted_at FROM deleted_words") }
        }

    private fun readTimes(sql: String): Map<String, Long> =
        database.readableDatabase.rawQuery(sql, null).use { cursor ->
            buildMap { while (cursor.moveToNext()) put(cursor.getString(0), cursor.getLong(1)) }
        }

    companion object {
        @Volatile private var instance: VocabularyRepository? = null

        fun get(context: Context): VocabularyRepository =
            instance ?: synchronized(this) {
                instance ?: VocabularyRepository(context.applicationContext).also { instance = it }
            }
    }
}

internal const val VOCABULARY_DB_VERSION = 2

private const val CREATE_DELETED_WORDS = "CREATE TABLE deleted_words (id TEXT PRIMARY KEY, deleted_at INTEGER NOT NULL)"

internal fun retireLegacyDownloadJobs(context: Context) {
    val scheduler = context.getSystemService(JobScheduler::class.java) ?: return
    try {
        for (job in scheduler.allPendingJobs) {
            val serviceName = job.service.className
            if (serviceName.contains("androidx.work") || serviceName.contains("SystemJobService")) {
                scheduler.cancel(job.id)
            }
        }
    } catch (_: Throwable) {
        // Framework JobScheduler query failures should never interrupt normal startup.
    }
}

internal fun encodeWord(w: SavedWord): JSONObject =
    JSONObject().apply {
        put("id", w.id)
        put("word", w.word)
        put("reading", w.reading)
        put("wordLanguage", w.wordLanguage)
        put("meaningLanguage", w.meaningLanguage)
        put("meaning", w.meaning)
        put("sentence", w.sentence)
        put("translatedSentence", w.translatedSentence)
        put("videoId", w.videoId)
        put("startMs", w.startMs)
        put("endMs", w.endMs)
        put("translated", w.translated)
        put("online", w.online)
        put("dueAt", w.dueAt)
        put("intervalMs", w.intervalMs)
        if (w.sentenceTranslations.isNotEmpty()) put("sentenceTranslations", JSONObject(w.sentenceTranslations))
        if (w.meanings.isNotEmpty()) put("meanings", JSONObject(w.meanings))
        if (w.personalNotes.isNotEmpty()) put("personalNotes", w.personalNotes)
        w.sourceTitle?.let { put("sourceTitle", it) }
        w.deck?.let { put("deck", it) }
        w.fsrsStability?.let { put("fsrsStability", it) }
        w.fsrsDifficulty?.let { put("fsrsDifficulty", it) }
        if (w.fsrsReps > 0) put("fsrsReps", w.fsrsReps)
        if (w.fsrsLapses > 0) put("fsrsLapses", w.fsrsLapses)
        if (w.fsrsLastReviewAt > 0L) put("fsrsLastReviewAt", w.fsrsLastReviewAt)
    }

private fun JSONObject.optFiniteDouble(name: String): Double? =
    if (!has(name) || isNull(name)) null else optDouble(name, Double.NaN).takeIf(Double::isFinite)

internal fun decodeWord(j: JSONObject): SavedWord =
    SavedWord(
        id = j.getString("id"),
        word = j.getString("word"),
        reading = if (j.isNull("reading")) null else j.getString("reading"),
        wordLanguage = j.getString("wordLanguage"),
        meaningLanguage = j.getString("meaningLanguage"),
        meaning = j.getString("meaning"),
        sentence = j.getString("sentence"),
        translatedSentence = if (j.isNull("translatedSentence")) null else j.getString("translatedSentence"),
        videoId = j.optString("videoId").takeIf { it.isNotBlank() },
        startMs = j.getLong("startMs"),
        endMs = j.getLong("endMs"),
        translated = j.getBoolean("translated"),
        online = j.optBoolean("online", false),
        dueAt = j.optLong("dueAt"),
        intervalMs = j.optLong("intervalMs"),
        sentenceTranslations = upstreamThirdLine(j) + decodeSentenceTranslations(j.optJSONObject("sentenceTranslations")),
        meanings = decodeSentenceTranslations(j.optJSONObject("meanings")),
        // "notes" is the name in upstream DualSub Replay's backups; they import into the same field.
        personalNotes = j.optString("personalNotes").ifEmpty { j.optString("notes") },
        sourceTitle = normalizeSourceTitle(j.optString("sourceTitle")),
        deck = if (j.isNull("deck")) null else cleanDeckName(j.optString("deck")),
        fsrsStability = j.optFiniteDouble("fsrsStability")?.takeIf { it > 0.0 },
        fsrsDifficulty =
            j.optFiniteDouble("fsrsDifficulty")?.takeIf { it in FsrsScheduler.MIN_DIFFICULTY..FsrsScheduler.MAX_DIFFICULTY },
        fsrsReps = j.optInt("fsrsReps", 0).coerceAtLeast(0),
        fsrsLapses = j.optInt("fsrsLapses", 0).coerceAtLeast(0),
        fsrsLastReviewAt = j.optLong("fsrsLastReviewAt", 0L).coerceAtLeast(0L),
    )

/** An upstream DualSub Replay backup's single third line, as one more sentence translation; empty when it has none. */
private fun upstreamThirdLine(j: JSONObject): Map<String, String> {
    val text = j.optString("thirdSentence").trim()
    val language = j.optString("thirdLanguage").trim()
    return if (text.isNotEmpty() && language.matches(Regex("[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*"))) mapOf(language to text) else emptyMap()
}

private fun decodeSentenceTranslations(json: JSONObject?): Map<String, String> {
    val result = LinkedHashMap<String, String>()
    json?.keys()?.forEach { language ->
        val text = json.optString(language)
        if (text.isNotBlank()) result[language] = text
    }
    return result
}
