// What the camera list does not say and the app wants to show: where each camera's clock is.
// The list (list.js, from the Live World Cameras project) names a camera only by a label, so
// the time zones are kept here, by label, with a zone for a whole view where one covers it.
// A camera that matches nothing simply shows no clock.

// The views in the order the site's own App.js lists them; World Airports is the site's
// opening view, so it is first here too. A view not named here goes at the end.
export const ORDER = [
  'WORLD_AIRPORTS', 'WORLD_CITIES', 'WORLD_RELIGIOUS_SITES', 'WORLD_ANIMALS',
  'WORLD_LANDMARKS', 'WORLD_BEACHES', 'US_CITIES', 'US_RAILWAYS',
  'US_AIR_SEA', 'NYC_TRAFFIC_VIDEOS', 'NYC_TRAFFIC_IMAGES', 'NYC_STREETS',
  'NYC_OLD_STREETS', 'JAPAN', 'THAILAND', 'UNDERWATER',
];

// Two of the site's views share a name ("NYC Traffic Cameras"), and a few are longer in the
// config than on the site's own list of views. These are the names from its README.
export const NAMES = {
  NYC_TRAFFIC_VIDEOS: 'NYC Traffic Videos',
  NYC_TRAFFIC_IMAGES: 'NYC Traffic Images',
  US_AIR_SEA: 'US Air & Sea',
};

// A view's emoji on the grid.
export const EMOJI = {
  WORLD_AIRPORTS: '✈️', WORLD_CITIES: '🏙️', WORLD_RELIGIOUS_SITES: '🛕', WORLD_ANIMALS: '🦁',
  WORLD_LANDMARKS: '🗼', WORLD_BEACHES: '🏖️', US_CITIES: '🌇', US_RAILWAYS: '🚂',
  US_AIR_SEA: '🚢', NYC_TRAFFIC_VIDEOS: '🚕', NYC_TRAFFIC_IMAGES: '🚦', NYC_STREETS: '🗽',
  NYC_OLD_STREETS: '🎞️', JAPAN: '🇯🇵', THAILAND: '🇹🇭', UNDERWATER: '🐠',
};

export const VIEW_ZONES = {
  JAPAN: 'Asia/Tokyo',
  THAILAND: 'Asia/Bangkok',
  NYC_STREETS: 'America/New_York',
  NYC_TRAFFIC_VIDEOS: 'America/New_York',
  NYC_TRAFFIC_IMAGES: 'America/New_York',
  NYC_OLD_STREETS: null,   // films of the past: there is no "now" to tell
};

const NY = 'America/New_York', CHI = 'America/Chicago', LA = 'America/Los_Angeles';
export const ZONES = {
  // airports, cities
  'Chicago': CHI, 'Chicago, IL': CHI, 'Greenland': 'America/Nuuk', 'Canary Islands': 'Atlantic/Canary',
  'Taiwan': 'Asia/Taipei', 'Sint Maarten': 'America/Lower_Princes', 'Tokyo': 'Asia/Tokyo',
  'Las Vegas': LA, 'Bangkok': 'Asia/Bangkok', 'London': 'Europe/London', 'Venice': 'Europe/Rome',
  'Dublin': 'Europe/Dublin', 'Seoul': 'Asia/Seoul', 'New York City': NY, 'Philadelphia': NY,
  'Rio de Janeiro': 'America/Sao_Paulo', 'Sydney': 'Australia/Sydney', 'Rome': 'Europe/Rome',
  // religious sites (the ISS keeps UTC)
  'ISS': 'UTC', 'Western Wall': 'Asia/Jerusalem', "St. Peter's Square": 'Europe/Rome',
  'Fátima': 'Europe/Lisbon', 'Aparecida': 'America/Sao_Paulo', 'Fushimi Inari': 'Asia/Tokyo',
  // animals
  'Namibia Waterhole': 'Africa/Windhoek', 'Northern Denmark': 'Europe/Copenhagen',
  'Los Angeles Cat Rescue': LA, 'Charles Sturt University': 'Australia/Sydney',
  'Seattle Aquarium': LA, 'Galveston Aquarium': CHI,
  // landmarks (the northern lights camera is at Churchill, Manitoba)
  'Sydney Opera House': 'Australia/Sydney', 'Mount Fuji': 'Asia/Tokyo', 'Aurora Borealis': 'America/Winnipeg',
  'Statue of Liberty': NY, 'Niagara Falls': 'America/Toronto', 'Kilauea Volcano': 'Pacific/Honolulu',
  // beaches
  'British Virgin Islands': 'America/Tortola', 'Curaçao': 'America/Curacao', 'Koh Samui': 'Asia/Bangkok',
  'Koh Phangan': 'Asia/Bangkok', 'Alabama': CHI, 'North Carolina': NY,
  // United States
  'Houston, TX': CHI, 'Houston': CHI, 'New Orleans, LA': CHI, 'Nashville, TN': CHI, 'Key West, FL': NY,
  'Los Angeles, CA': LA, 'Los Angeles': LA, 'La Grange, KY': NY, 'Flagstaff, AZ': 'America/Phoenix',
  'Saint Paul, MN': CHI, 'Ashland, VA': NY, 'Fort Madison, IA': CHI,
  'San Francisco': LA, 'San Diego': LA, 'Miami': NY, 'Duluth': CHI,
  // underwater
  'Florida': NY, 'Honduras': 'America/Tegucigalpa', 'Catalina Island': LA, 'Anacapa Island': LA,
  'Monterey Bay': LA,
};

export function zoneOf(view, label) {
  if (label in ZONES) return ZONES[label];
  return VIEW_ZONES[view] ?? null;
}
