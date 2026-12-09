@fail
Feature: A session's name

  Every session has a name: it heads the Workspace, the participants' screen
  and the saved file's name. So a name is never blank. A new session is named
  after the day it starts until the facilitator renames it, and a saved
  session without a name gets one when it is loaded.

  Rule: A new session is named after the day it starts

    Scenario Outline: The name is the day the session starts
      Given a new session started on <day>
      Then the session is named "<name>"

      Examples:
        | day              | name                |
        | 9 December 2026  | Session 9 Dec 2026  |
        | 1 January 2027   | Session 1 Jan 2027  |

  Rule: A name is trimmed, never blank and at most 80 characters

    Background:
      Given a new session started on 9 December 2026

    Scenario: Spaces around a name are dropped
      When it is named "  Sprint 42  "
      Then the session is named "Sprint 42"

    Scenario: A blank name keeps the name the session had
      Given it is named "Sprint 42"
      When it is named "   "
      Then the session is named "Sprint 42"

    Scenario: A longer name is cut at 80 characters
      When it is named with 100 characters
      Then the session's name has 80 characters

  Rule: A saved session without a name is named after the day it is loaded

    Scenario: A blank name gets the day of the load
      Given a saved session named "   " estimated in days with the items
        | item  | state     |
        | Login | estimated |
      When it is restored on 10 December 2026
      Then the session is named "Session 10 Dec 2026"

    Scenario: A longer saved name is cut at 80 characters
      Given a saved session named with 100 characters
      When it is restored on 10 December 2026
      Then the session's name has 80 characters
