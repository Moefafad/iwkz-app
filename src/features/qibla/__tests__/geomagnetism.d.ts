declare module 'geomagnetism' {
  export function model(date?: Date): {
    point(coordinates: [latitude: number, longitude: number, altitudeKm?: number]): { decl: number };
  };
}
