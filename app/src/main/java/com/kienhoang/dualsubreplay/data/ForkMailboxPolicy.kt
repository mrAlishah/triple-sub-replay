package com.kienhoang.dualsubreplay.data

internal val FORK_MAILBOX_MESSAGES: Set<AppMessage> = AppMessage.entries.toSet()

/**
 * Whether the hourly check asks for the signed messages file ([REMOTE_MESSAGES_URL], owner request 2026-12-16). Not in
 * this fork: its repository has no `messages` branch and the app trusts only upstream's signing key, so the request could
 * only get a 404 and tell GitHub that the phone runs the app. The built-in messages above come through the switches file
 * and are not affected; the signing and link rules in `RemoteMessages.kt` are untouched.
 */
internal val FORK_SIGNED_MESSAGES_REQUESTED: Boolean = false

/** Whether the check asks for the signed messages file: the fork allows it and the learner's Messages from us is on. */
internal fun signedMessagesRequested(
    messagesFromUs: Boolean,
    forkRequestsThem: Boolean = FORK_SIGNED_MESSAGES_REQUESTED,
): Boolean = forkRequestsThem && messagesFromUs
