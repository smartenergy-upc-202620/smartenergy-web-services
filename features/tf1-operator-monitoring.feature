@tf1 @us01 @us07 @security
Feature: Authorised energy ingestion and automatic alerts
  Scenario: Record a normal laboratory reading
    Given an authorised operator and an active threshold of 5 kWh
    When the operator registers a synthetic reading of 2 kWh
    Then the measurement is persisted
    And the evaluation is completed with no generated alert

  Scenario: Record a peak laboratory reading
    Given an authorised operator and an active threshold of 5 kWh
    When the operator registers a synthetic reading of 9 kWh
    Then the measurement is persisted
    And the alert service automatically generates an alert

  Scenario: Reject unauthorised operations
    Given a visitor without operator authorisation
    When the visitor attempts to register a reading
    Then the operation is rejected before the measurement is written

  Scenario: Identify an uncertain alert evaluation
    Given a measurement was persisted
    When the alert service cannot confirm its evaluation
    Then the response identifies an unknown evaluation outcome
    And the gateway does not automatically repeat the write
