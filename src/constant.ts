export const markers = [
  { name: 'Normal Marker', zhName: '普通地点', fileName: 'star' },
  { name: 'Favorite', zhName: '心愿收藏', fileName: 'favorite' },
  { name: 'Airport', zhName: '机场', fileName: 'airport' },
  { name: 'Bus Stop', zhName: '交通站点', fileName: 'bus-stop' },
  { name: 'Natural Scenery', zhName: '自然风光', fileName: 'forest' },
  { name: 'Gas Station', zhName: '加油站', fileName: 'gas-station' },
  { name: 'Harbor', zhName: '港口码头', fileName: 'harbor' },
  { name: 'Hospital', zhName: '医疗应急', fileName: 'hospital' },
  { name: 'Parking', zhName: '停车场', fileName: 'parking' },
  { name: 'Restaurant', zhName: '美食餐厅', fileName: 'restaurant' },
  { name: 'Shopping', zhName: '购物商圈', fileName: 'shopping' },
  { name: 'Scenic Spot', zhName: '热门景点', fileName: 'studio' },
  { name: 'Camping/Hotel', zhName: '酒店住宿', fileName: 'town-hall' },
];

export function getMarkerLabel(fileName: string, language: string): string {
  const found = markers.find((m) => m.fileName === fileName);
  if (!found) return fileName;
  return language === 'zh' ? found.zhName : found.name;
}