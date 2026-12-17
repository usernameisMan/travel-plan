# PlanPinGo

A travel planner where people pin places on a map, arrange them into day-by-day routes, and share the result.

## Language

**Place Type（地点类型）**:
The category a pinned place belongs to, chosen from a fixed list of thirteen (e.g. 热门景点, 美食餐厅, 酒店住宿); it decides how the place's marker looks on the map.
_Avoid_: marker type, icon, fileName, category

**Place Type alias**:
Another vocabulary's name for a Place Type, such as the AI planner's `scenic` / `nature` / `hotel`; always translated into a Place Type before it is shown or stored.
_Avoid_: AI type
