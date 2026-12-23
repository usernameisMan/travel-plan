// Names of the thirteen Place Types. Keys are stored in the database; keep in step with
// apps/web/src/lib/placeTypes.ts.
const { isZh } = require("./i18n");

const DEFAULT_PLACE_TYPE = "star";

/** key: [Chinese, English] */
const NAMES = {
  studio: ["热门景点", "Scenic Spot"],
  restaurant: ["美食餐厅", "Restaurant"],
  "town-hall": ["酒店住宿", "Camping/Hotel"],
  forest: ["自然风光", "Natural Scenery"],
  shopping: ["购物商圈", "Shopping"],
  "bus-stop": ["交通站点", "Bus Stop"],
  favorite: ["心愿收藏", "Favorite"],
  star: ["普通地点", "Normal Marker"],
  airport: ["机场", "Airport"],
  harbor: ["港口码头", "Harbor"],
  parking: ["停车场", "Parking"],
  "gas-station": ["加油站", "Gas Station"],
  hospital: ["医疗应急", "Hospital"],
};

const ALIASES = { scenic: "studio", hotel: "town-hall", transport: "bus-stop", nature: "forest" };

function placeTypeName(raw) {
  const value = String(raw || "").trim().toLowerCase();
  const names = NAMES[value] || NAMES[ALIASES[value]] || NAMES[DEFAULT_PLACE_TYPE];
  return names[isZh ? 0 : 1];
}

module.exports = { placeTypeName };
