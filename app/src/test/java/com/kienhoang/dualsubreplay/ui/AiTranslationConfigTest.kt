package com.kienhoang.dualsubreplay.ui

import android.content.SharedPreferences
import com.kienhoang.dualsubreplay.R
import com.kienhoang.dualsubreplay.assistant.AI_TRANSLATION_MODEL_PREFERENCE
import com.kienhoang.dualsubreplay.assistant.AI_TRANSLATION_PROVIDER_PREFERENCE
import com.kienhoang.dualsubreplay.assistant.AiAssistantSettings
import com.kienhoang.dualsubreplay.assistant.AiChatException
import com.kienhoang.dualsubreplay.assistant.AiChatRequest
import com.kienhoang.dualsubreplay.assistant.AiChatTransport
import com.kienhoang.dualsubreplay.assistant.AiEffort
import com.kienhoang.dualsubreplay.assistant.AiErrorKind
import com.kienhoang.dualsubreplay.assistant.AiKeyPacer
import com.kienhoang.dualsubreplay.assistant.AiKeyStore
import com.kienhoang.dualsubreplay.assistant.AiModelInfo
import com.kienhoang.dualsubreplay.assistant.AiModelLister
import com.kienhoang.dualsubreplay.assistant.AiProvider
import com.kienhoang.dualsubreplay.assistant.AiReply
import com.kienhoang.dualsubreplay.assistant.AiThinking
import com.kienhoang.dualsubreplay.assistant.AiTranslationChoices
import com.kienhoang.dualsubreplay.assistant.FakeCipher
import com.kienhoang.dualsubreplay.assistant.MapStorage
import com.kienhoang.dualsubreplay.assistant.SecretCipher
import com.kienhoang.dualsubreplay.assistant.aiTranslationModel
import com.kienhoang.dualsubreplay.chatgpt.CHATGPT_PLAN_SCOPE
import com.kienhoang.dualsubreplay.chatgpt.ChatGptApi
import com.kienhoang.dualsubreplay.chatgpt.ChatGptCredentialStore
import com.kienhoang.dualsubreplay.chatgpt.ChatGptCredentials
import com.kienhoang.dualsubreplay.chatgpt.ChatGptGate
import com.kienhoang.dualsubreplay.chatgpt.ChatGptModel
import com.kienhoang.dualsubreplay.chatgpt.ChatGptSession
import com.kienhoang.dualsubreplay.chatgpt.ChatGptSubscription
import com.kienhoang.dualsubreplay.translation.TranslationProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Map-backed preferences for strings and booleans (the translation mode), shared by the tests of this package. */
internal class FakePrefs : SharedPreferences {
    val map = mutableMapOf<String, String>()
    val booleans = mutableMapOf<String, Boolean>()

    override fun getString(
        key: String,
        defValue: String?,
    ): String? = map[key] ?: defValue

    override fun edit(): SharedPreferences.Editor =
        object : SharedPreferences.Editor {
            private val pending = mutableMapOf<String, String?>()
            private val pendingBooleans = mutableMapOf<String, Boolean?>()

            override fun putString(
                key: String,
                value: String?,
            ) = apply { pending[key] = value }

            override fun remove(key: String) =
                apply {
                    pending[key] = null
                    pendingBooleans[key] = null
                }

            override fun apply() {
                pending.forEach { (key, value) -> if (value == null) map.remove(key) else map[key] = value }
                pendingBooleans.forEach { (key, value) -> if (value == null) booleans.remove(key) else booleans[key] = value }
            }

            override fun commit(): Boolean = true.also { apply() }

            override fun clear() =
                apply {
                    map.clear()
                    booleans.clear()
                }

            override fun putStringSet(
                key: String,
                values: MutableSet<String>?,
            ) = this

            override fun putInt(
                key: String,
                value: Int,
            ) = this

            override fun putLong(
                key: String,
                value: Long,
            ) = this

            override fun putFloat(
                key: String,
                value: Float,
            ) = this

            override fun putBoolean(
                key: String,
                value: Boolean,
            ) = apply { pendingBooleans[key] = value }
        }

    override fun getAll(): MutableMap<String, *> = map.toMutableMap()

    override fun getStringSet(
        key: String,
        defValues: MutableSet<String>?,
    ): MutableSet<String>? = defValues

    override fun getInt(
        key: String,
        defValue: Int,
    ) = defValue

    override fun getLong(
        key: String,
        defValue: Long,
    ) = defValue

    override fun getFloat(
        key: String,
        defValue: Float,
    ) = defValue

    override fun getBoolean(
        key: String,
        defValue: Boolean,
    ) = booleans[key] ?: defValue

    override fun contains(key: String) = key in map || key in booleans

    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit

    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit
}

private object OpenCipher : SecretCipher {
    override fun encrypt(plain: ByteArray) = plain

    override fun decrypt(sealed: ByteArray) = sealed
}

private class GptApi : ChatGptApi {
    var streams = 0

    override suspend fun exchange(
        clientId: String,
        code: String,
        verifier: String,
        redirectUri: String,
    ) = error("unused")

    override suspend fun refresh(
        clientId: String,
        refreshToken: String,
    ) = error("unused")

    override suspend fun revoke(
        clientId: String,
        token: String,
    ) = Unit

    override suspend fun jwks() = error("unused")

    override suspend fun models(accessToken: String) = listOf(ChatGptModel("gpt-x", "GPT X"), ChatGptModel("gpt-y", "GPT Y"))

    override suspend fun stream(
        accessToken: String,
        body: String,
        onText: (String) -> Unit,
    ): String {
        streams++
        onText("من هر روز آلمانی یاد می‌گیرم.")
        return "من هر روز آلمانی یاد می‌گیرم."
    }
}

class AiTranslationConfigTest {
    private val prefs = FakePrefs()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val keyStore = AiKeyStore(MapStorage(), FakeCipher())
    private val gptApi = GptApi()
    private val gptStore = ChatGptCredentialStore(MapStorage(), OpenCipher)
    private var reloads = 0
    private val requests = mutableListOf<AiChatRequest>()
    private var lists = 0
    private var assistant = AiAssistantSettings(provider = AiProvider.GEMINI)
    private var transportFailure: AiChatException? = null

    private val transport =
        AiChatTransport { request ->
            requests += request
            transportFailure?.let { throw it }
            AiReply("Ich lerne → ترجمه")
        }

    private val claudeModels =
        listOf(
            AiModelInfo("claude-opus-5-5", name = "Claude Opus 5.5", efforts = setOf("low", "medium", "high", "xhigh", "max")),
            AiModelInfo("claude-haiku-5-5", name = "Claude Haiku 5.5", efforts = setOf("low", "medium", "high")),
        )
    private val geminiModels =
        listOf(AiModelInfo("gemini-flash-lite-latest"), AiModelInfo("gemini-flash-latest"), AiModelInfo("gemini-3-flash-preview"))
    private var gate: kotlinx.coroutines.CompletableDeferred<Unit>? = null
    private val lister =
        AiModelLister { _, _, format ->
            lists++
            gate?.await()
            if (format == com.kienhoang.dualsubreplay.assistant.AiWireFormat.ANTHROPIC_MESSAGES) claudeModels else geminiModels
        }

    private val chatGpt =
        ChatGptSubscription(
            prefs,
            gptStore,
            gptApi,
            ChatGptSession(gptStore, gptApi),
            ChatGptGate(),
            scope,
            "TripleSub",
            { },
        ) { reloads++ }

    private var urgentBuilt = 0

    private val config =
        AiTranslationConfig(
            choices = AiTranslationChoices(FakePrefsView(prefs)) { chatGpt.useSubscription },
            assistant = { assistant },
            keyStore = keyStore,
            lister = lister,
            chatGpt = chatGpt,
            scope = scope,
            buildKeyed = { provider, model, effort, drop ->
                aiTranslationModel(provider, model, effort, provider.baseUrl, keyStore, transport, AiKeyPacer(intervalMs = 0), drop)
            },
            buildUrgent = { provider, model, effort ->
                urgentBuilt++
                aiTranslationModel(
                    provider,
                    model,
                    effort,
                    provider.baseUrl,
                    keyStore,
                    transport,
                    AiKeyPacer(intervalMs = 0),
                    urgent = true,
                )
            },
        ) { reloads++ }

    private class FakePrefsView(
        private val prefs: FakePrefs,
    ) : com.kienhoang.dualsubreplay.assistant.AiTranslationPrefs {
        override fun get(key: String) = prefs.map[key]

        override fun put(
            key: String,
            value: String?,
        ) {
            if (value == null) prefs.map.remove(key) else prefs.map[key] = value
        }
    }

    private fun addKeys() {
        keyStore.add(AiProvider.GEMINI, "AIzaGeminiKey0000000000000000000000000")
        keyStore.add(AiProvider.CLAUDE, "sk-ant-claudeKey0000000000000000000000000")
    }

    private fun signInChatGpt() {
        gptStore.save(
            ChatGptCredentials("oaiapp_1", "sub-1", null, "id", "access", "refresh", Long.MAX_VALUE / 2, setOf(CHATGPT_PLAN_SCOPE), null),
        )
    }

    private suspend fun loaded() = withTimeout(5000) { config.state.first { it.modelsState == AiModelsState.LOADED } }

    @Test
    fun existingUsersStartOnTheAssistantsServiceWithNothingSaved() {
        assertEquals("gemini", config.state.value.accessId)
        assertFalse(chatGpt.useSubscription)
        // The old "follow the assistant" default is frozen on first read; nothing else is saved (the chat levels are frozen when
        // the view model asks, after the open tab's profile is applied).
        assertEquals(mapOf(AI_TRANSLATION_PROVIDER_PREFERENCE to "gemini"), prefs.map)
        assertEquals(0, reloads)
    }

    @Test
    fun anUnknownProviderCannotBeSelectedAndStartsNothing() {
        addKeys()
        config.selectAccess("claude_subscription")
        config.selectAccess("not_a_provider")
        assertEquals("gemini", config.state.value.accessId)
        assertEquals(0, reloads)
        assertEquals(0, requests.size)
        assertEquals(0, gptApi.streams)
        assertEquals("gemini", prefs.map[AI_TRANSLATION_PROVIDER_PREFERENCE])
    }

    @Test
    fun switchingProvidersReturnsEachProvidersModelAndEffort() =
        runBlocking {
            addKeys()
            config.ensureModels()
            loaded()
            config.selectModel("gemini-3-flash-preview")
            config.selectEffort(AiEffort.MINIMAL)

            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-opus-5-5")
            config.selectEffort(AiEffort.MAX)
            assertEquals("claude-opus-5-5", config.state.value.model)
            assertEquals(AiEffort.MAX, config.state.value.effort)

            config.selectAccess("gemini")
            withTimeout(5000) { config.state.first { it.accessId == "gemini" && it.modelsState == AiModelsState.LOADED } }
            assertEquals("gemini-3-flash-preview", config.state.value.model)
            assertEquals(AiEffort.MINIMAL, config.state.value.effort)

            config.selectAccess("claude")
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            assertEquals("claude-opus-5-5", config.state.value.model)
            assertEquals(AiEffort.MAX, config.state.value.effort)
            // The AI assistant's own service is untouched by any of this.
            assertEquals(AiProvider.GEMINI, assistant.provider)
        }

    @Test
    fun eachModelOffersOnlyItsOwnEffortLevelsAndAnUnsupportedSavedLevelWaitsInTheBackground() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-opus-5-5")
            assertTrue(AiEffort.MAX in config.state.value.effortOptions)
            config.selectEffort(AiEffort.MAX)

            config.selectModel("claude-haiku-5-5")
            val haiku = config.state.value
            assertEquals(listOf(AiEffort.AUTO, AiEffort.LOW, AiEffort.MEDIUM, AiEffort.HIGH), haiku.effortOptions)
            assertEquals(AiEffort.AUTO, haiku.effort)
            assertEquals("the saved choice is kept", AiEffort.MAX, haiku.savedEffort)
            // A level the model lacks cannot be chosen.
            config.selectEffort(AiEffort.XHIGH)
            assertEquals(AiEffort.MAX, config.state.value.savedEffort)

            config.selectModel("claude-opus-5-5")
            assertEquals(AiEffort.MAX, config.state.value.effort)
        }

    @Test
    fun theRequestCarriesTheEffortOnlyWhenOneIsInForceAndTheScopeFollowsIt() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-haiku-5-5")
            val automatic = config.translationModel()!!
            automatic.ask("s", "u")
            assertNull(requests.last().reasoningEffort)
            assertEquals("claude/claude-haiku-5-5", automatic.scope)

            config.selectEffort(AiEffort.LOW)
            val low = config.translationModel()!!
            low.ask("s", "u")
            assertEquals("low", requests.last().reasoningEffort)
            assertEquals("claude/claude-haiku-5-5@low", low.scope)
            assertTrue(low.scope != automatic.scope)
            assertTrue(requests.all { it.apiKey.startsWith("sk-ant-") })
        }

    @Test
    fun anUrgentModelUsesTheChosenServiceModelAndEffortAndTheSameCacheScope() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-haiku-5-5")
            config.selectEffort(AiEffort.LOW)
            val background = config.translationModel()!!
            assertEquals("a background model is not built the urgent way", 0, urgentBuilt)
            val urgent = config.translationModel(urgent = true)!!
            assertEquals(1, urgentBuilt)
            assertEquals(background.scope, urgent.scope)
            urgent.ask("s", "u")
            assertEquals("low", requests.last().reasoningEffort)
            assertTrue(requests.all { it.apiKey.startsWith("sk-ant-") })
        }

    @Test
    fun apiKeysAndTheChatGptSessionAreNeverMixedUp() =
        runBlocking {
            // Only Gemini has a key: Claude gets no model, and nothing is asked of Gemini instead.
            keyStore.add(AiProvider.GEMINI, "AIzaGeminiKey0000000000000000000000000")
            config.selectAccess("claude")
            assertNull(config.translationModel())
            assertFalse(config.state.value.keyPresent)
            withTimeout(5000) { config.state.first { it.modelsState == AiModelsState.NEEDS_CONNECTION } }

            // ChatGPT without a session is no model either, although API keys exist.
            config.selectAccess("chatgpt")
            assertNull(config.translationModel())
            assertEquals(0, requests.size)
            assertEquals(0, gptApi.streams)
        }

    @Test
    fun chatGptSubscriptionStillTranslatesWithoutAnyApiKey() =
        runBlocking {
            signInChatGpt()
            config.selectAccess("chatgpt")
            withTimeout(5000) { config.state.first { it.isChatGpt && it.modelsState == AiModelsState.LOADED } }
            assertEquals(
                listOf("gpt-x", "gpt-y"),
                config.state.value.models
                    .map { it.id },
            )
            assertEquals("gpt-x", config.state.value.model)
            assertEquals(listOf(AiEffort.AUTO), config.state.value.effortOptions)
            val model = config.translationModel()!!
            assertTrue(model.scope.startsWith("chatgpt/gpt-x/"))
            assertEquals("من هر روز آلمانی یاد می‌گیرم.", model.ask("s", "u"))
            assertEquals(1, gptApi.streams)
            assertEquals(0, requests.size)
            assertEquals("the ChatGPT effort is never selectable", false, AiEffort.HIGH in config.state.value.effortOptions)
        }

    @Test
    fun everyChangeReloadsTheVideoOnceAndNothingIsSentToAProviderByChoosing() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            assertEquals(1, reloads)
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-opus-5-5")
            config.selectEffort(AiEffort.HIGH)
            assertEquals(3, reloads)
            // Choosing the same thing again changes nothing; choosing today's default saves it without reloading.
            config.selectModel("claude-opus-5-5")
            config.selectAccess("claude")
            config.selectEffort(AiEffort.HIGH)
            assertEquals(3, reloads)
            // Listing models is free metadata; no translation request was made.
            assertTrue(lists >= 1)
            assertEquals(0, requests.size)
        }

    @Test
    fun aModelTheUserSetIsSentAsItIsEvenWhenTheListNoLongerHasIt() =
        runBlocking {
            addKeys()
            prefs.map["ai_translation_model_gemini"] = "gemini-retired"
            config.ensureModels()
            val state = loaded()
            assertEquals("gemini-retired", state.model)
            assertEquals("gemini-retired", prefs.map["ai_translation_model_gemini"])
        }

    @Test
    fun theModelBoxInAiAssistantIsTheTranslationModelWhenNothingOlderIsSaved() {
        assistant = AiAssistantSettings(models = mapOf(AiProvider.GEMINI to "gemini-3-flash-preview"))
        assertEquals("gemini-3-flash-preview", config.current().model)
    }

    @Test
    fun aModelSavedForTranslationBeforeKeepsWinningUntilTheBoxIsEdited() {
        prefs.map["ai_translation_model_gemini"] = "gemini-flash-latest"
        assistant = AiAssistantSettings(models = mapOf(AiProvider.GEMINI to "gemini-3-flash-preview"))
        assertEquals("gemini-flash-latest", config.current().model)
        assertEquals("gemini-flash-latest", prefs.map["ai_translation_model_gemini"])
        assistant = assistant.copy(unifiedModels = setOf(AiProvider.GEMINI))
        assertEquals("gemini-3-flash-preview", config.current().model)
        // The older value is not deleted either way.
        assertEquals("gemini-flash-latest", prefs.map["ai_translation_model_gemini"])
    }

    @Test
    fun theChatThinkingLevelNoLongerMovesTheTranslationEffortOrReloadsTheVideo() {
        assertEquals(AiEffort.AUTO, config.current().savedEffort)
        assistant = AiAssistantSettings(thinkings = mapOf(AiProvider.GEMINI to AiThinking.HIGH))
        assertEquals(AiEffort.AUTO, config.current().savedEffort)
        assertEquals(AiEffort.AUTO, config.current().effort)
        assertNull(prefs.map["ai_translation_effort_gemini"])
        assertEquals(0, reloads)
    }

    @Test
    fun theChatLevelIsFrozenAsTheTranslationLevelOnceAndThenTranslationStandsOnItsOwn() {
        // An install from before translation had its own level: the chat's High is what translated, so High is kept.
        prefs.map.remove("ai_translation_efforts_frozen")
        val choices = AiTranslationChoices(FakePrefsView(prefs)) { false }
        choices.freezeEfforts(chatThinking = { provider -> AiThinking.HIGH.takeIf { provider == AiProvider.GEMINI } })
        config.resetChoice()
        assertEquals(AiEffort.HIGH, config.current().savedEffort)
        // The chat moves on; translation does not, and nothing reloads.
        assistant = AiAssistantSettings(thinkings = mapOf(AiProvider.GEMINI to AiThinking.LOW))
        assertEquals(AiEffort.HIGH, config.current().savedEffort)
        assertEquals(0, reloads)
        // Its own pick wins over the frozen level, and the frozen one stays for tabs that have not picked.
        config.selectEffort(AiEffort.LOW)
        assertEquals(AiEffort.LOW, config.current().savedEffort)
        assertEquals("high", prefs.map["ai_translation_effort_frozen_gemini"])
    }

    @Test
    fun freezingTellsTheCallerWhichLevelsWereFrozenAndOnlyOnce() {
        assistant =
            AiAssistantSettings(thinkings = mapOf(AiProvider.GEMINI to AiThinking.HIGH, AiProvider.CLAUDE to AiThinking.AUTO))
        // Only the open tab held an older level; its own key is made the frozen level, not left to win over it.
        prefs.map["ai_translation_effort_gemini"] = "minimal"
        val told = mutableMapOf<String, AiEffort>()
        config.freezeEfforts { provider, level -> told[provider] = level }
        assertEquals(mapOf("gemini" to AiEffort.HIGH, "claude" to AiEffort.AUTO), told)
        assertEquals("high", prefs.map["ai_translation_effort_gemini"])
        assertEquals("high", prefs.map["ai_translation_effort_frozen_gemini"])
        assertEquals(AiEffort.HIGH, config.current().savedEffort)
        // The next start changes nothing, whatever the chat level became.
        assistant = AiAssistantSettings(thinkings = mapOf(AiProvider.GEMINI to AiThinking.LOW))
        val again = mutableListOf<String>()
        config.freezeEfforts { provider, _ -> again += provider }
        assertEquals(emptyList<String>(), again)
        assertEquals("high", prefs.map["ai_translation_effort_frozen_gemini"])
    }

    @Test
    fun aServiceWhoseChatLevelWasNeverSetKeepsWhateverItHadAndFreezesNothing() {
        assistant = AiAssistantSettings(provider = AiProvider.GEMINI)
        prefs.map["ai_translation_effort_gemini"] = "minimal"
        val told = mutableListOf<String>()
        config.freezeEfforts { provider, _ -> told += provider }
        assertEquals(emptyList<String>(), told)
        assertEquals(AiEffort.MINIMAL, config.current().savedEffort)
        assertNull(prefs.map["ai_translation_effort_frozen_gemini"])
    }

    @Test
    fun theTranslationLevelIsItsOwnChoiceThatReloadsAndChangesTheCacheIdentity() {
        addKeys()
        val automatic = config.translationModel()!!.scope
        config.selectEffort(AiEffort.MEDIUM)
        assertEquals("medium", prefs.map["ai_translation_effort_gemini"])
        assertEquals(1, reloads)
        val medium = config.translationModel()!!.scope
        assertTrue(medium.endsWith("@medium"))
        assertTrue(automatic != medium)
        // A chat change in between changes neither the scope nor the video.
        assistant = AiAssistantSettings(thinkings = mapOf(AiProvider.GEMINI to AiThinking.HIGH))
        assertEquals(medium, config.translationModel()!!.scope)
        assertEquals(1, reloads)
    }

    @Test
    fun chatGptSubscriptionStaysAutomaticOnly() {
        signInChatGpt()
        config.selectAccess("chatgpt")
        assertEquals(listOf(AiEffort.AUTO), config.current().effortOptions)
        config.selectEffort(AiEffort.HIGH)
        assertEquals(AiEffort.AUTO, config.current().effort)
        assertNull(prefs.map["ai_translation_effort_chatgpt"])
    }

    @Test
    fun everyServiceIsListedWithWhetherItCanAnswer() =
        runBlocking {
            addKeys()
            assertEquals(setOf("gemini", "claude"), config.current().connected)
            signInChatGpt()
            config.selectAccess("chatgpt")
            val state = withTimeout(5000) { config.state.first { it.isChatGpt && it.modelsState == AiModelsState.LOADED } }
            assertEquals(setOf("gemini", "claude", "chatgpt"), state.connected)
        }

    @Test
    fun theOlderSingleModelSettingStillSelectsTheAssistantsServiceModel() {
        prefs.map[AI_TRANSLATION_MODEL_PREFERENCE] = "gemini-flash-latest"
        config.resetChoice()
        assertEquals("gemini-flash-latest", config.state.value.model)
        assertEquals(
            "claude-haiku-5-5",
            run {
                config.selectAccess("claude")
                config.state.value.model
            },
        )
    }

    @Test
    fun testTranslationUsesTheSelectedProviderAndNamesWhoAnswered() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-haiku-5-5")
            config.selectEffort(AiEffort.LOW)
            config.test()
            val outcome = withTimeout(5000) { config.state.first { it.test != null } }.test!!
            assertEquals("claude", outcome.accessId)
            assertEquals("claude-haiku-5-5", outcome.model)
            assertEquals(AiEffort.LOW, outcome.effort)
            assertEquals("Ich lerne → ترجمه", outcome.text)
            assertEquals(TranslationProvider.AI_PROVIDER, outcome.origin?.provider)
            assertEquals("claude/claude-haiku-5-5@low", outcome.origin?.model)
            assertEquals("low", requests.single().reasoningEffort)
            assertNull(outcome.errorRes)
        }

    @Test
    fun aRefusedEffortFailsTheTestWithAClearMessageAndKeepsTheSavedChoice() =
        runBlocking {
            addKeys()
            config.selectAccess("claude")
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("claude-opus-5-5")
            config.selectEffort(AiEffort.XHIGH)
            transportFailure = AiChatException(AiErrorKind.BAD_REQUEST)
            config.test()
            val outcome = withTimeout(5000) { config.state.first { it.test != null } }.test!!
            assertEquals(R.string.ai_translation_test_effort_refused, outcome.errorRes)
            assertNull(outcome.text)
            assertEquals(AiEffort.XHIGH, config.state.value.savedEffort)
            assertEquals("claude-opus-5-5", config.state.value.model)
        }

    @Test
    fun testTranslationWithoutAKeyNeverUsesAnotherProvider() =
        runBlocking {
            keyStore.add(AiProvider.GEMINI, "AIzaGeminiKey0000000000000000000000000")
            config.selectAccess("claude")
            config.test()
            // No Claude key: the test says so, and nothing is sent to Gemini or anyone else instead.
            val outcome = withTimeout(5000) { config.state.first { it.test != null } }.test!!
            assertEquals(R.string.ai_translation_test_no_key, outcome.errorRes)
            assertEquals(0, requests.size)
        }

    @Test
    fun resettingStartsAgainFromTheAssistantsService() {
        addKeys()
        config.selectAccess("claude")
        assertEquals("claude", config.current().accessId)
        prefs.map.clear()
        config.resetChoice()
        // current(), not state.value: the flow can lag one emission, which failed this test on a busy machine.
        assertEquals("gemini", config.current().accessId)
    }

    @Test
    fun theTranslationServiceIsFrozenFromTheAssistantOnFirstReadAndNeverFollowsItAgain() {
        addKeys()
        // First read, with the assistant on Gemini: that is what translation used, so that is what it keeps.
        assertEquals("gemini", config.accessId)
        assistant = AiAssistantSettings(provider = AiProvider.CLAUDE)
        assertEquals("gemini", config.accessId)
        assertEquals("gemini", prefs.map[AI_TRANSLATION_PROVIDER_PREFERENCE])
        assertTrue(config.translationModel()!!.scope.startsWith("gemini/"))
        assertEquals(0, reloads)
    }

    @Test
    fun aChatGptTranslationServiceNeverTurnsIntoAKeyedOneWhenTheAssistantChanges() {
        addKeys()
        signInChatGpt()
        config.selectAccess("chatgpt")
        assistant = AiAssistantSettings(provider = AiProvider.CLAUDE)
        assertEquals("chatgpt", config.accessId)
        assistant = AiAssistantSettings(provider = AiProvider.GEMINI, chatGptService = false)
        assertEquals("chatgpt", config.accessId)
        assertEquals(0, requests.size)
    }

    @Test
    fun aSavedClaudeLevelIsUsedOnTheWireBeforeTheModelListIsRead() =
        runBlocking {
            addKeys()
            prefs.map["ai_translation_provider"] = "claude"
            prefs.map["ai_translation_model_claude"] = "claude-opus-5-5"
            prefs.map["ai_translation_effort_claude"] = "high"
            val model = config.translationModel()!!
            assertEquals("claude/claude-opus-5-5@high", model.scope)
            model.ask("s", "u")
            assertEquals("high", requests.single().reasoningEffort)
        }

    @Test
    fun theModelListCorrectsATrustedLevelAndTranslatesAgainOnlyWhenSomethingChanged() =
        runBlocking {
            addKeys()
            prefs.map["ai_translation_provider"] = "claude"
            prefs.map["ai_translation_model_claude"] = "claude-haiku-5-5"
            prefs.map["ai_translation_effort_claude"] = "max"
            config.resetChoice()
            assertEquals(AiEffort.MAX, config.state.value.effort)
            config.ensureModels()
            withTimeout(5000) { config.state.first { it.accessId == "claude" && it.modelsState == AiModelsState.LOADED } }
            // Haiku does not report max: Automatic is in force now, the saved level waits, and the video translates again once.
            assertEquals(AiEffort.AUTO, config.state.value.effort)
            assertEquals(AiEffort.MAX, config.state.value.savedEffort)
            withTimeout(5000) { while (reloads < 1) kotlinx.coroutines.delay(10) }
            assertEquals(1, reloads)
        }

    @Test
    fun aCancelledModelLoadNeverLeavesTheProviderStuckOnLoading() =
        runBlocking {
            addKeys()
            gate = kotlinx.coroutines.CompletableDeferred()
            config.ensureModels()
            assertEquals(AiModelsState.LOADING, config.state.value.modelsState)
            config.resetChoice()
            gate!!.complete(Unit)
            withTimeout(5000) { config.state.first { it.modelsState != AiModelsState.LOADING } }
            val before = lists
            config.ensureModels(force = true)
            loaded()
            assertTrue("a later refresh really loads again", lists > before)
        }

    @Test
    fun chatGptAndAnApiProviderCanBeSwitchedBackAndForthWithoutLosingEitherOne() =
        runBlocking {
            signInChatGpt()
            addKeys()
            config.selectAccess("chatgpt")
            withTimeout(5000) { config.state.first { it.isChatGpt && it.modelsState == AiModelsState.LOADED } }
            config.selectModel("gpt-y")
            assertTrue(chatGpt.useSubscription)

            config.selectAccess("claude")
            assertFalse(chatGpt.useSubscription)
            assertEquals("keys", prefs.map["ai_access_method"])
            assertEquals("claude", config.accessId)
            assertTrue(config.translationModel()!!.scope.startsWith("claude/"))

            config.selectAccess("chatgpt")
            assertTrue(chatGpt.useSubscription)
            withTimeout(5000) { config.state.first { it.isChatGpt && it.modelsState == AiModelsState.LOADED } }
            assertEquals("gpt-y", config.state.value.model)
            assertTrue(config.translationModel()!!.scope.startsWith("chatgpt/gpt-y/"))
            assertEquals("the API provider choice is remembered", "claude", prefs.map[AI_TRANSLATION_PROVIDER_PREFERENCE])
        }
}
