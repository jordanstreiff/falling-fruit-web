import { useEffect, useRef } from 'react'
import { useSelector } from 'react-redux'

import { MapType } from '../../constants/settings'
import { createLocationMarker } from './createMarker'

// Only show labels for locations within this many metres of the panorama centre.
const PANORAMA_LABEL_RADIUS_METRES = 100

/**
 * Approximate distance in metres between two lat/lng points using a simple
 * equirectangular projection. Accurate enough for short distances (< ~1 km)
 * and avoids calling the Google Maps geometry library.
 */
const approxDistanceMetres = (lat1, lng1, lat2, lng2) => {
  const R = 6_371_000 // Earth radius in metres
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const avgLat = ((lat1 + lat2) / 2) * (Math.PI / 180)
  const x = dLng * Math.cos(avgLat)
  return R * Math.sqrt(dLat * dLat + x * x)
}

const LocationMarkers = ({
  locations,
  googleMap,
  getGoogleMaps,
  onLocationClick,
  showLabels,
}) => {
  const markersRef = useRef(new Map())
  const typesAccess = useSelector((state) => state.type.typesAccess)
  const { types: selectedTypes } = useSelector((state) => state.filter)
  const { mapType } = useSelector((state) => state.settings)
  const invertColors = mapType === MapType.Hybrid
  const panoramaReady = useSelector((state) => state.map.panoramaReady)

  // Always up-to-date reference to the click handler so that marker listeners
  // registered at creation time don't capture a stale closure. This is the key
  // fix: when showStreetView changes in MapPage the parent passes a new
  // onLocationClick, but existing Google Maps listeners would otherwise keep
  // the old one. By indirecting through a ref the listener always calls the
  // current handler.
  const onLocationClickRef = useRef(onLocationClick)
  useEffect(() => {
    onLocationClickRef.current = onLocationClick
  }, [onLocationClick])

  // When Street View is active, PanoramaHandler dispatches updateLastMapView
  // as the user moves through the panorama, so the viewport center always
  // reflects the current panorama position.
  const viewportCenter = useSelector(
    (state) => state.viewport.lastMapView?.center,
  )

  // Determine the current render target: panorama when Street View is active,
  // otherwise the regular map.
  const getMapTarget = () => {
    if (panoramaReady && googleMap) {
      return googleMap.getStreetView()
    }
    return googleMap
  }

  /**
   * Returns whether a location's label should be shown, taking into account
   * the panorama-radius filter when Street View is active.
   */
  const shouldShowLabel = (location) => {
    if (panoramaReady) {
      if (!viewportCenter) {
        return false
      }
      const dist = approxDistanceMetres(
        viewportCenter.lat,
        viewportCenter.lng,
        location.lat,
        location.lng,
      )
      return dist <= PANORAMA_LABEL_RADIUS_METRES
    }
    return showLabels
  }

  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const currentMarkers = markersRef.current
    const mapTarget = getMapTarget()

    if (!mapTarget) {
      return
    }

    const newLocationIds = new Set(locations.map((loc) => loc.id))
    const existingLocationIds = new Set(currentMarkers.keys())

    // Remove markers that are no longer in the locations list
    existingLocationIds.forEach((locationId) => {
      if (!newLocationIds.has(locationId)) {
        const marker = currentMarkers.get(locationId)
        if (marker) {
          marker.detachHoverListeners()
          marker.removeLabel()
          marker.setMap(null)
          google.event.clearInstanceListeners(marker)
          currentMarkers.delete(locationId)
        }
      }
    })

    // When the render target changes (map ↔ panorama), move all existing
    // markers to the new target.
    currentMarkers.forEach((marker) => {
      if (marker.getMap() !== mapTarget) {
        marker.setMap(mapTarget)
        if (marker._label) {
          marker._label.setMap(mapTarget)
        }
      }
    })

    const locationsNeedingNewMarkers = locations.filter(
      (loc) => !existingLocationIds.has(loc.id),
    )
    const locationsNeedingUpdate = locations.filter((loc) =>
      existingLocationIds.has(loc.id),
    )

    locationsNeedingUpdate.forEach((location) => {
      const marker = currentMarkers.get(location.id)
      const prevLocation = marker._location

      if (
        prevLocation.lat !== location.lat ||
        prevLocation.lng !== location.lng
      ) {
        marker.updatePosition(location.lat, location.lng)
      }

      if (marker._isSaved !== Boolean(location.in_list)) {
        marker.updateSavedState(Boolean(location.in_list))
      }
    })

    const createNewMarkers = () => {
      locationsNeedingNewMarkers.forEach((location) => {
        const marker = createLocationMarker(google, mapTarget, location, {
          optimized: locations.length > 100,
        })

        // Use the ref so this listener always calls the latest onLocationClick,
        // even after showStreetView (or any other dependency) changes in the
        // parent without the marker being recreated.
        google.event.addListener(marker, 'click', (event) => {
          event.stop()
          onLocationClickRef.current?.(location)
        })

        currentMarkers.set(location.id, marker)
      })
    }

    // Check if the projection is already available; if not, wait for it.
    const overlay = new google.OverlayView()
    overlay.onAdd = () => void 0
    overlay.draw = () => void 0
    overlay.onRemove = () => void 0
    overlay.setMap(mapTarget)

    if (overlay.getProjection()) {
      overlay.setMap(null)
      createNewMarkers()
    } else {
      const listener = google.event.addListenerOnce(
        mapTarget,
        'projection_changed',
        () => {
          overlay.setMap(null)
          createNewMarkers()
        },
      )
      return () => {
        google.event.removeListener(listener)
        overlay.setMap(null)
      }
    }

    currentMarkers.forEach((marker) => {
      const effectiveShowLabel = shouldShowLabel(marker._location)
      marker.syncLabel(
        typesAccess,
        selectedTypes,
        effectiveShowLabel,
        invertColors,
      )
    })
  }, [
    locations,
    googleMap,
    getGoogleMaps,
    typesAccess,
    selectedTypes,
    showLabels,
    invertColors,
    panoramaReady,
    viewportCenter,
  ])

  useEffect(
    () => () => {
      const google = getGoogleMaps?.()
      if (!google) {
        return
      }

      markersRef.current.forEach((marker) => {
        marker.detachHoverListeners()
        marker.removeLabel()
        marker.setMap(null)
        google.event.clearInstanceListeners(marker)
      })

      markersRef.current.clear()
    },
    [getGoogleMaps],
  )

  return null
}

export default LocationMarkers
