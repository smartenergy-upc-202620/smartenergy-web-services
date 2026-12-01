@sprint-4 @us08
Feature: Saving recommendations
  Scenario: Detect opportunities in five energy readings
    Given a device has readings 2, 2, 2.5, 2.5 and 9 kWh at the documented times
    When the client requests its recommendations with tariff 0.7
    Then the response status is 200
    And the recommendations include INCREASING_TREND, PEAK_CONSUMPTION and OFF_HOURS_CONSUMPTION
    And the estimated savings are 7.167, 5.4 and 0.5 kWh
  Scenario: Insufficient readings
    Given a device has fewer than three measurements
    When the client requests its recommendations
    Then the response status is 200
    And hasSufficientData is false
  Scenario: Invalid tariff
    When the client requests recommendations with tariff 0
    Then the response status is 400
