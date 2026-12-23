// Names of the thirteen Place Types. Keys are stored in the database; keep in step with
// apps/web/src/lib/placeTypes.ts.
const DEFAULT_PLACE_TYPE = "star";

const NAMES = {
  studio: "热门景点",
  restaurant: "美食餐厅",
  "town-hall": "酒店住宿",
  forest: "自然风光",
  shopping: "购物商圈",
  "bus-stop": "交通站点",
  favorite: "心愿收藏",
  star: "普通地点",
  airport: "机场",
  harbor: "港口码头",
  parking: "停车场",
  "gas-station": "加油站",
  hospital: "医疗应急",
};

const ALIASES = { scenic: "studio", hotel: "town-hall", transport: "bus-stop", nature: "forest" };

function placeTypeName(raw) {
  const value = String(raw || "").trim().toLowerCase();
  return NAMES[value] || NAMES[ALIASES[value]] || NAMES[DEFAULT_PLACE_TYPE];
}

module.exports = { placeTypeName };
