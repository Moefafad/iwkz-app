import { haversineDistanceKm } from './locationPolicy';

export type OfflineCity = { name: string; country: string; lat: number; lon: number };

export function findNearestOfflineCity(lat: number, lon: number, cities: readonly OfflineCity[], maxRadiusKm = 35): OfflineCity | null {
  let nearest: OfflineCity | null = null;
  let nearestDistance = maxRadiusKm;
  for (const city of cities) {
    const distance = haversineDistanceKm(
      { latitude: lat, longitude: lon },
      { latitude: city.lat, longitude: city.lon },
    );
    if (distance <= maxRadiusKm && (nearest === null || distance < nearestDistance)) {
      nearest = city;
      nearestDistance = distance;
    }
  }
  return nearest;
}
