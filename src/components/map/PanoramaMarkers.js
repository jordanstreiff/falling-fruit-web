import { useEffect, useRef } from 'react'
import { useSelector } from 'react-redux'

import { createLocationMarker, createSelectedPinMarker } from './createMarker'

/**
 * Renders location markers (and a selected-pin for the chosen location) onto a
 * StreetViewPanorama, keeping them in sync with the `locations` prop exactly
 * the same way LocationMarkers does for the main map.
 *
 * Props:
 *   locations          - array of location objects to render
 *   panorama           - google.maps.StreetViewPanorama instance
 *   getGoogleMaps      - function returning the google.maps namespace
 *   selectedLocationId - id of the currently selected location (gets a pin)
 *   showLabels         - whether to show labels on markers
 */
const PanoramaMarkers = ({
  locations,
  panorama,
  getGoogleMaps,
  selectedLocationId,
  showLabels,
}) => {
  // Map from location.id -> { locationMarker, selectedPinMarker | null }
  const markersRef = useRef(new Map())
  const typesAccess = useSelector((state) => state.type.typesAccess)
  const { types: selectedTypes } = useSelector((state) => state.filter)

  useEffect(() => {
    if (!panorama || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const currentMarkers = markersRef.current

    const newLocationIds = new Set(locations.map((loc) => loc.id))
    const existingLocationIds = new Set(currentMarkers.keys())

    // Remove markers for locations no longer in the list
    existingLocationIds.forEach((locationId) => {
      if (!newLocationIds.has(locationId)) {
        const entry = currentMarkers.get(locationId)
        if (entry) {
          entry.locationMarker.removeLabel?.()
          entry.locationMarker.setMap(null)
          google.event.clearInstanceListeners(entry.locationMarker)
          if (entry.selectedPinMarker) {
            entry.selectedPinMarker.setMap(null)
            google.event.clearInstanceListeners(entry.selectedPinMarker)
          }
          currentMarkers.delete(locationId)
        }
      }
    })

    const locationsNeedingNewMarkers = locations.filter(
      (loc) => !existingLocationIds.has(loc.id),
    )
    const locationsNeedingUpdate = locations.filter((loc) =>
      existingLocationIds.has(loc.id),
    )

    // Update existing markers
    locationsNeedingUpdate.forEach((location) => {
      const entry = currentMarkers.get(location.id)
      const { locationMarker } = entry
      const prevLocation = locationMarker._location

      if (
        prevLocation.lat !== location.lat ||
        prevLocation.lng !== location.lng
      ) {
        locationMarker.updatePosition(location.lat, location.lng)
        if (entry.selectedPinMarker) {
          entry.selectedPinMarker.updatePosition?.(location.lat, location.lng)
        }
      }

      // Sync selected-pin presence: add if now selected, remove if no longer
      const shouldHavePin = location.id === selectedLocationId
      if (shouldHavePin && !entry.selectedPinMarker) {
        entry.selectedPinMarker = createSelectedPinMarker(
          google,
          panorama,
          location,
        )
      } else if (!shouldHavePin && entry.selectedPinMarker) {
        entry.selectedPinMarker.setMap(null)
        google.event.clearInstanceListeners(entry.selectedPinMarker)
        entry.selectedPinMarker = null
      }
    })

    const createNewMarkers = () => {
      locationsNeedingNewMarkers.forEach((location) => {
        const locationMarker = createLocationMarker(google, panorama, location)
        locationMarker.setLabel(typesAccess, selectedTypes, showLabels, true)

        let selectedPinMarker = null
        if (location.id === selectedLocationId) {
          selectedPinMarker = createSelectedPinMarker(
            google,
            panorama,
            location,
          )
        }

        currentMarkers.set(location.id, { locationMarker, selectedPinMarker })
      })
    }

    // Wait for the panorama projection to be ready before placing markers
    const overlay = new google.OverlayView()
    overlay.onAdd = () => void 0
    overlay.draw = () => void 0
    overlay.onRemove = () => void 0
    overlay.setMap(panorama)

    if (overlay.getProjection()) {
      overlay.setMap(null)
      createNewMarkers()
    } else {
      const listener = google.event.addListenerOnce(
        panorama,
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

    // Sync labels on all existing markers
    currentMarkers.forEach(({ locationMarker }) => {
      locationMarker.syncLabel?.(typesAccess, selectedTypes, showLabels, true)
    })
  }, [
    locations,
    panorama,
    getGoogleMaps,
    selectedLocationId,
    typesAccess,
    selectedTypes,
    showLabels,
  ])

  // Cleanup all markers on unmount
  useEffect(
    () => () => {
      const google = getGoogleMaps?.()
      if (!google) {
        return
      }

      markersRef.current.forEach(({ locationMarker, selectedPinMarker }) => {
        locationMarker.removeLabel?.()
        locationMarker.setMap(null)
        google.event.clearInstanceListeners(locationMarker)
        if (selectedPinMarker) {
          selectedPinMarker.setMap(null)
          google.event.clearInstanceListeners(selectedPinMarker)
        }
      })

      markersRef.current.clear()
    },
    [getGoogleMaps],
  )

  return null
}

export default PanoramaMarkers
