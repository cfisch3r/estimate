Feature: A browser that leaves a session and joins it again connects

  Reconnect leaves the room and joins the same room again at once, without
  waiting for the leave to finish. The network library must let that second
  join through and connect it like any other.

  Scenario: A browser rejoining the same session connects again
    Given browsers "A" and "B" have joined the same session
    When browser "A" leaves the session and joins it again at once
    Then browsers "A" and "B" are connected to each other
    And a message browser "A" sends reaches browser "B"
