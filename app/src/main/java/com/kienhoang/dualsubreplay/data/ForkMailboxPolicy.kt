package com.kienhoang.dualsubreplay.data

/**
 * The upstream mailbox messages TripleSub Replay shows (owner decision 2026-12-02: all of them). The
 * remote switches come from upstream's `remote-config/switches.json`; the Play build still skips
 * messages that are GitHub-build only (see [messagesForBuild]).
 */
internal val FORK_MAILBOX_MESSAGES: Set<AppMessage> = AppMessage.entries.toSet()
