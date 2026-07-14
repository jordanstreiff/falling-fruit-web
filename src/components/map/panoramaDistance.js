/**
 * Utilities for computing distances and bounds adjustments when the user
 * navigates through Street View.
 */

const EARTH_RADIUS_METRES = 6_371_000

/**
 * Approximate distance in metres between two lat/lng points using a simple
 * equirectangular projection. Accurate enough for short distances (< ~1 km).
 *
 * @param {number} lat1
 * @param {number} lng1
 * @param {number} lat2
 * @param {number} lng2
 * @returns {number} Distance in metres.
 */
export const approxDistanceMetres = (lat1, lng1, lat2, lng2) => {
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const avgLat = ((lat1 + lat2) / 2) * (Math.PI / 180)
  const x = dLng * Math.cos(avgLat)
  return EARTH_RADIUS_METRES * Math.sqrt(dLat * dLat + x * x)
}

/**
 * Returns the half-width and half-height of a bounds rectangle in metres,
 * measured from its centre.
 *
 * @param {{ north: number, south: number, east: number, west: number }} bounds
 * @returns {{ halfWidthMetres: number, halfHeightMetres: number }}
 */
export const boundsHalfExtentsMetres = (bounds) => {
  const { north, south, east, west } = bounds
  const centerLat = (north + south) / 2
  const centerLng = (east + west) / 2

  const halfHeightMetres = approxDistanceMetres(
    centerLat,
    centerLng,
    north,
    centerLng,
  )
  const halfWidthMetres = approxDistanceMetres(
    centerLat,
    centerLng,
    centerLat,
    east,
  )

  return { halfWidthMetres, halfHeightMetres }
}

/**
 * Returns true if `position` is significantly outside `bounds` – specifically,
 * if the position lies outside the bounds shrunk by `marginFraction` on each
 * side. A `marginFraction` of 0.25 means the position must be within the inner
 * 50 % of the bounds (25 % margin on each side) to be considered "still inside".
 *
 * @param {{ lat: number, lng: number }} position
 * @param {{ north: number, south: number, east: number, west: number }} bounds
 * @param {number} [marginFraction=0.25]
 * @returns {boolean}
 */
export const isSignificantlyOutsideBounds = (
  position,
  bounds,
  marginFraction = 0.25,
) => {
  const { north, south, east, west } = bounds
  const latSpan = north - south
  const lngSpan = east - west

  const innerNorth = north - latSpan * marginFraction
  const innerSouth = south + latSpan * marginFraction
  const innerEast = east - lngSpan * marginFraction
  const innerWest = west + lngSpan * marginFraction

  return (
    position.lat > innerNorth ||
    position.lat < innerSouth ||
    position.lng > innerEast ||
    position.lng < innerWest
  )
}

/**
 * Returns a new bounds rectangle centred on `position` with the same
 * lat/lng span as the original `bounds`.
 *
 * @param {{ lat: number, lng: number }} position
 * @param {{ north: number, south: number, east: number, west: number }} bounds
 * @returns {{ north: number, south: number, east: number, west: number }}
 */
export const recentreBounds = (position, bounds) => {
  const { north, south, east, west } = bounds
  const halfLatSpan = (north - south) / 2
  const halfLngSpan = (east - west) / 2

  return {
    north: position.lat + halfLatSpan,
    south: position.lat - halfLatSpan,
    east: position.lng + halfLngSpan,
    west: position.lng - halfLngSpan,
  }
}
