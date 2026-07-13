import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'

import { MapType } from '../../constants/settings'
import { createLocationMarker } from './createMarker'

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
  const invertColors = mapType === MapType.Hybrid
  const streetViewOpen = useSelector((state) => state.location.streetViewOpen)

  // Handles creating, removing, and repositioning markers.
  // Does NOT depend on hoveredLocationId.
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const currentMarkers = markersRef.current

    // If street view is open, disconnect the locations here, and manage them there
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

    const locationsNeedingNewMarkers = visibleLocations.filter(
      (loc) => !existingLocationIds.has(loc.id),
    )
    const locationsNeedingUpdate = visibleLocations.filter((loc) =>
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
      return () => {
        google.event.removeListener(listener)
        overlay.setMap(null)
      }
    }
  }, [locations, googleMap, getGoogleMaps, onLocationClick, streetViewOpen])

  // Handles label visibility only. Runs cheaply when hover or label-related
  // state changes, without touching marker creation/removal.
  useEffect(() => {
    const currentMarkers = markersRef.current

    currentMarkers.forEach((marker, locationId) => {
      const isHovered = hoveredLocationId === locationId
      const shouldShowLabel = showLabels || isHovered

      if (shouldShowLabel && !marker._label) {
        marker.setLabel(typesAccess, selectedTypes, isHovered, invertColors)
      } else if (!shouldShowLabel && marker._label) {
        marker.removeLabel()
      } else if (marker._label) {
        marker._label.sync(typesAccess, selectedTypes, isHovered, invertColors)
      }
    })
  }, [hoveredLocationId, showLabels, typesAccess, selectedTypes, invertColors])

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
