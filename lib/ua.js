// Detects "button phones" / feature-phone browsers (Opera Mini, Nokia, KaiOS, etc.)
// These browsers get Lite mode: plain HTML + forms, no JavaScript required.
const LITE_PATTERNS = [
  /opera mini/i,
  /j2me|midp|cldc|profile\/midp/i,
  /nokia/i,
  /symbian|series ?4?0|series ?60|s60v/i,
  /sonyericsson/i,
  /blackberry/i,
  /kaios/i,
  /samsung[- ]?(gt|e|sgh|sch|c\d)/i,
  /\bmot-|motorola/i,
  /\blg-|\blg\/|\blge?\/|lm-/,
  /up\.browser|up\/4|openwave|netfront|obigo|teleca|maui/i,
  /wapbrowser|wapsite|alphasms/i,
];

function detectMode(ua) {
  if (!ua) return 'full';
  return LITE_PATTERNS.some((re) => re.test(ua)) ? 'lite' : 'full';
}

module.exports = { detectMode };
