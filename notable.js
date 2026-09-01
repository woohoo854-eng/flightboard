const fs = require('fs');
const path = require('path');

let notableRules = null;

function loadNotableRules(rulesPath = path.join(__dirname, 'data', 'notable-rules.json')) {
  try {
    notableRules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
    return notableRules;
  } catch (err) {
    notableRules = null;
    throw new Error(`Failed to load notable rules from ${rulesPath}: ${err.message}`);
  }
}

function getNotableFlightInfo({ typecode, registration, altitude, verticalRate }) {
  if (!notableRules) {
    return { notable: false, notableReason: null };
  }

  const typeCodeUpper = String(typecode || '').toUpperCase();
  const regUpper = String(registration || '').toUpperCase();

  const prefixes = notableRules.typeCodePrefixes || {};
  const exact    = notableRules.exactTypeCodes || {};
  const CATEGORIES = [
    ['cargo',      'Cargo / special'],
    ['widebody',   'Wide-body long-haul'],
    ['privateJet', 'Private jet']
  ];

  if (typeCodeUpper) {
    for (const [category, reason] of CATEGORIES) {
      // Short designators (C5, C17) are matched whole: as prefixes they would
      // swallow C172, C525 and friends.
      if ((exact[category] || []).includes(typeCodeUpper)) {
        return { notable: true, notableReason: reason };
      }
      for (const prefix of prefixes[category] || []) {
        if (typeCodeUpper.startsWith(prefix)) {
          return { notable: true, notableReason: reason };
        }
      }
    }
  }

  if (regUpper && notableRules.specialRegistrations && notableRules.specialRegistrations[regUpper]) {
    return { notable: true, notableReason: notableRules.specialRegistrations[regUpper] };
  }

  const altitudeThreshold = notableRules.altitudeThresholdFt;
  if (typeof altitude === 'number' && altitude > altitudeThreshold) {
    return { notable: true, notableReason: 'High altitude' };
  }

  const verticalRateThreshold = notableRules.verticalRateThresholdFpm;
  if (typeof verticalRate === 'number' && Math.abs(verticalRate) > verticalRateThreshold) {
    return { notable: true, notableReason: 'Aggressive climb/descent' };
  }

  return { notable: false, notableReason: null };
}

module.exports = {
  loadNotableRules,
  getNotableFlightInfo
};
