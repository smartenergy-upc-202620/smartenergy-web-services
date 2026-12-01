@sprint-4 @us09
Feature: Evaluate a saving action
  Scenario: Consumption decreases after an action
    Given a device consumed 12 kWh before the action and 9 kWh after it
    And each completed window contains at least two readings
    When the client requests a seven day evaluation
    Then the response status is 200
    And the result is reduced
    And percentageChange is -25 and savedKwh is 3
  Scenario: Insufficient measurements
    Given the after window contains fewer than two measurements
    When the client requests the evaluation
    Then the response status is 200
    And hasSufficientData is false
  Scenario: Invalid window
    When the client requests a zero day window
    Then the response status is 400
