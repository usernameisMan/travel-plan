interface MapLocation {
  lng: number;
  lat: number;
  title?: string;
  address?: string;
}

export interface MapApp {
  name: string;
  icon: string;
  color: string;
  isAvailable: () => boolean;
  getUrl: (location: MapLocation) => string;
}

// SSR-safe platform detection
const isIOS = () => {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
};

const isAndroid = () => {
  if (typeof navigator === "undefined") return false;
  return /Android/.test(navigator.userAgent);
};

// ─── Coordinate conversions (WGS-84 → GCJ-02 / BD-09 for China map apps) ─────
const PI = Math.PI;
const A = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChina(lng: number, lat: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  r += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3;
  r += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3;
  return r;
}

function transformLng(x: number, y: number): number {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  r += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3;
  r += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3;
  return r;
}

export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  if (outOfChina(lng, lat)) return [lng, lat];
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return [lng + dLng, lat + dLat];
}

export function wgs84ToBd09(lng: number, lat: number): [number, number] {
  const [gLng, gLat] = wgs84ToGcj02(lng, lat);
  const xPi = (PI * 3000.0) / 180.0;
  const z = Math.sqrt(gLng * gLng + gLat * gLat) + 0.00002 * Math.sin(gLat * xPi);
  const theta = Math.atan2(gLat, gLng) + 0.000003 * Math.cos(gLng * xPi);
  return [z * Math.cos(theta) + 0.0065, z * Math.sin(theta) + 0.006];
}

export const mapApps: MapApp[] = [
  {
    name: 'Apple Maps',
    icon: 'A',
    color: '#007AFF',
    isAvailable: () => isIOS(),
    getUrl: (location: MapLocation) => {
      const { lng, lat, title } = location;
      return `maps://?q=${encodeURIComponent(title || 'Location')}&ll=${lat},${lng}`;
    }
  },
  {
    name: 'Google Maps',
    icon: 'G',
    color: '#4285F4',
    isAvailable: () => true,
    getUrl: (location: MapLocation) => {
      const { lng, lat, title } = location;
      if (isIOS()) {
        return `comgooglemaps://?q=${lat},${lng}&center=${lat},${lng}&zoom=16`;
      } else if (isAndroid()) {
        return `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(title || 'Location')})`;
      } else {
        return `https://maps.google.com/maps?q=${lat},${lng}&z=16`;
      }
    }
  },
  {
    name: '高德地图',
    icon: '高',
    color: '#00C853',
    isAvailable: () => true,
    getUrl: (location: MapLocation) => {
      const [gLng, gLat] = wgs84ToGcj02(location.lng, location.lat);
      const { title } = location;
      if (isIOS()) {
        return `iosamap://navi?sourceApplication=planpingo&poiname=${encodeURIComponent(title || 'Location')}&lat=${gLat}&lon=${gLng}&dev=0`;
      } else if (isAndroid()) {
        return `androidamap://navi?sourceApplication=planpingo&poiname=${encodeURIComponent(title || 'Location')}&lat=${gLat}&lon=${gLng}&dev=0`;
      } else {
        return `https://uri.amap.com/navigation?to=${gLng},${gLat},${encodeURIComponent(title || 'Location')}&mode=car&coordinate=gaode`;
      }
    }
  },
  {
    name: '百度地图',
    icon: '百',
    color: '#2196F3',
    isAvailable: () => true,
    getUrl: (location: MapLocation) => {
      const [bLng, bLat] = wgs84ToBd09(location.lng, location.lat);
      const { title } = location;
      if (isIOS() || isAndroid()) {
        return `baidumap://map/direction?destination=latlng:${bLat},${bLng}|name:${encodeURIComponent(title || 'Location')}&coord_type=bd09ll&mode=driving`;
      } else {
        return `https://api.map.baidu.com/marker?location=${bLat},${bLng}&title=${encodeURIComponent(title || 'Location')}&output=html&coord_type=bd09ll`;
      }
    }
  }
];

export const openInMapApp = (app: MapApp, location: MapLocation) => {
  const url = app.getUrl(location);

  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  } catch (error) {
    console.error('Failed to open map app:', error);
    window.open(
      `https://maps.google.com/maps?q=${location.lat},${location.lng}&z=16`,
      '_blank',
      'noopener,noreferrer'
    );
  }
};

/** Whether a WGS-84 point is in mainland China, where Amap and Baidu know the roads better than Google */
export const isInChina = (lng: number, lat: number) => !outOfChina(lng, lat);

const CHINA_ORDER = ['高德地图', '百度地图', 'Apple Maps', 'Google Maps'];

/** Map apps this device can open; for a place in China, the Chinese apps come first */
export const getAvailableMapApps = (location?: Pick<MapLocation, 'lng' | 'lat'>): MapApp[] => {
  const apps = mapApps.filter(app => app.isAvailable());
  if (!location || !isInChina(location.lng, location.lat)) return apps;
  return [...apps].sort((a, b) => CHINA_ORDER.indexOf(a.name) - CHINA_ORDER.indexOf(b.name));
}; 