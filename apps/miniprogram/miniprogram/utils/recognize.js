// Works out what someone put into the search box: a share code, a link to a route or a creator, or a
// place to search for.
// Creators paste whole messages into chats (title, intro, link, code), so codes and links are found
// anywhere in the text.

// Same alphabet as the backend's generateRedeemCode: no 0/O/1/I
const CODE = /PPG[-–—－\s]*([2-9A-HJ-NP-Z]{4})[-–—－\s]*([2-9A-HJ-NP-Z]{4})(?![0-9A-Z])/i;
const CODE_START = /(^|[^A-Z])PPG[-–—－\s]*[0-9A-Z]/i;
const SHARED_LINK = /\/shared\/([0-9A-Za-z_-]+)/;
const ROUTE_LINK = /\/travelPlans\/(\d+)/;
const CREATOR_LINK = /\/creators\/([0-9a-f]{20})/;

/**
 * @returns {{type:"empty"}|{type:"code",code:string}|{type:"incompleteCode"}|{type:"shared",shareCode:string}
 *   |{type:"route",id:string}|{type:"creator",id:string}|{type:"search",q:string}}
 */
function recognize(raw) {
  const text = String(raw || "").trim();
  if (!text) return { type: "empty" };
  // A code first: a message with both a link and a code is about unlocking that route
  const code = CODE.exec(text);
  if (code) return { type: "code", code: `PPG-${code[1]}-${code[2]}`.toUpperCase() };
  const shared = SHARED_LINK.exec(text);
  if (shared) return { type: "shared", shareCode: shared[1] };
  const route = ROUTE_LINK.exec(text);
  if (route) return { type: "route", id: route[1] };
  const creator = CREATOR_LINK.exec(text);
  if (creator) return { type: "creator", id: creator[1] };
  if (CODE_START.test(text)) return { type: "incompleteCode" };
  return { type: "search", q: text.replace(/\s+/g, " ").slice(0, 50) };
}

module.exports = { recognize };
