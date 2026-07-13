import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'

import { createLocationMarker } from './locationMarkerHelpers'

const LocationMarkers = ({
  locations,
  googleMap,
  getGoogleMaps,
  onLocationClick,
  showLabels,
}) => {
  const markersRef = useRef(new Map())
  const [hoveredLocationId, setHoveredLocationId] = useState(null)
  const typesAccess = useSelector((state) => state.type.typesAccess)
  const { types: selectedTypes } = useSelector((state) => state.filter)
  const { mapType } = useSelector((state) => state.settings)
  const streetViewOpen = useSelector((state) => state.location.streetViewOpen)

  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const currentMarkers = markersRef.current

    // While Street View is open, Google projects the map markers into the
    // panorama. Hide them all there; PanoramaHandler draws the dots and
    // fruit-name labels (and the selected "here" pin) for the panorama instead.
    const visibleLocations = streetViewOpen ? [] : locations

    const newLocationIds = new Set(visibleLocations.map((loc) => loc.id))
    const existingLocationIds = new Set(currentMarkers.keys())

    existingLocationIds.forEach((locationId) => {
      if (!newLocationIds.has(locationId)) {
        const marker = currentMarkers.get(locationId)
        if (marker) {
          marker.removeLabel()
          marker.setMap(null)
          google.event.clearInstanceListeners(marker)
          currentMarkers.delete(locationId)
        }
      }
    })

    // Separate locations into those that need new markers created vs updated.
    const locationsNeedingNewMarkers = visibleLocations.filter(
      (loc) => !existingLocationIds.has(loc.id),
    )
    const locationsNeedingUpdate = visibleLocations.filter((loc) =>
      existingLocationIds.has(loc.id),
    )

    // Update existing markers immediately — no projection needed.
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

    // Create new markers only once the projection is ready, so that
    // OverlayView.draw() can always project immediately without a guard.
    const createNewMarkers = () => {
      locationsNeedingNewMarkers.forEach((location) => {
        const marker = createLocationMarker(google, googleMap, location, {
          optimized: visibleLocations.length > 100,
        })

        google.event.addListener(marker, 'mouseover', () => {
          setHoveredLocationId(location.id)
        })

        google.event.addListener(marker, 'mouseout', () => {
          setHoveredLocationId(null)
        })

        if (onLocationClick) {
          google.event.addListener(marker, 'click', (event) => {
            event.stop()
            onLocationClick(location)
          })
        }

        currentMarkers.set(location.id, marker)
      })
    }

    // Check if the projection is already available; if not, wait for it.
    const overlay = new google.OverlayView()
    overlay.onAdd = () => void 0
    overlay.draw = () => void 0
    overlay.onRemove = () => void 0
    overlay.setMap(googleMap)

    if (overlay.getProjection()) {
      overlay.setMap(null)
      createNewMarkers()
    } else {
      const listener = google.event.addListenerOnce(
        googleMap,
        'projection_changed',
        () => {
          overlay.setMap(null)
          createNewMarkers()
        },
      )
      // Return a cleanup that removes the listener if the effect re-runs before
      // the projection fires.
      return () => {
        google.event.removeListener(listener)
        overlay.setMap(null)
      }
    }

    currentMarkers.forEach((marker, locationId) => {
      const isHovered = hoveredLocationId === locationId
      const shouldShowLabel = showLabels || isHovered

      if (shouldShowLabel && !marker._label) {
        marker.setLabel(typesAccess, selectedTypes, isHovered, mapType)
      }

      if (!shouldShowLabel && marker._label) {
        marker.removeLabel()
      }

      if (marker._label) {
        marker.updateLabelPane(isHovered)
        marker.updateLabelStyle(mapType)
        marker.updateLabel(typesAccess, selectedTypes)
      }
    })
  }, [
    locations,
    googleMap,
    getGoogleMaps,
    onLocationClick,
    typesAccess,
    selectedTypes,
    showLabels,
    hoveredLocationId,
    mapType,
    streetViewOpen,
  ])

  useEffect(
    () => () => {
      const google = getGoogleMaps?.()
      if (!google) {
        return
      }

      markersRef.current.forEach((marker) => {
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
