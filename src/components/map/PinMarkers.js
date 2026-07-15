import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'

import { updatePosition } from '../../redux/locationSlice'
import { createDraggablePin, createSelectedPin } from './createPinMarker'

/**
 * PinMarkers manages the selected-location pin and the draggable editing pin
 * as native Google Maps markers (not overlays).
 *
 * - Selected pin: shown whenever a location is selected (viewing or editing).
 *   Changes appearance based on editing state.
 * - Draggable pin: shown on desktop when adding or editing a location.
 *   Fires redux updatePosition on drag end only.
 *
 * The central immovable pin (mobile add/edit) and the tooltip remain as
 * overlay components and are NOT managed here.
 *
 * Props:
 *   googleMap       - google.maps.Map instance
 *   getGoogleMaps   - function returning the Google Maps API object
 *   selectedLocation - { lat, lng, id, ... } or null
 *   isEditing       - bool: location is being edited
 *   isAdding        - bool: location is being added
 *   isDesktop       - bool
 */
const PinMarkers = ({
  googleMap,
  getGoogleMaps,
  selectedLocation,
  isEditing,
  isAdding,
  isDesktop,
}) => {
  const dispatch = useDispatch()

  const position = useSelector((state) => state.location.position)

  const [draggablePosition, setDraggablePosition] = useState(
    isDesktop ? position : null,
  )

  useEffect(() => {
    setDraggablePosition(isDesktop ? position : null)
  }, [position, isDesktop])

  const selectedPinRef = useRef(null)
  const draggablePinRef = useRef(null)
  const isDraggingRef = useRef(false)

  // ── Selected pin ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()

    if (!selectedLocation) {
      // Remove pin if no location selected
      if (selectedPinRef.current) {
        selectedPinRef.current.setMap(null)
        selectedPinRef.current = null
      }
      return
    }

    if (!selectedPinRef.current) {
      // Create a new selected pin
      selectedPinRef.current = createSelectedPin(
        google,
        googleMap,
        { lat: selectedLocation.lat, lng: selectedLocation.lng },
        { isEditing },
      )
    } else {
      // Update existing pin
      selectedPinRef.current.updatePosition(
        selectedLocation.lat,
        selectedLocation.lng,
      )
      selectedPinRef.current.updateEditingState(isEditing)

      // Ensure it's on the right map (e.g. after panorama toggle)
      if (selectedPinRef.current.getMap() !== googleMap) {
        selectedPinRef.current.setMap(googleMap)
      }
    }

    return () => {
      if (selectedPinRef.current) {
        selectedPinRef.current.setMap(null)
        selectedPinRef.current = null
      }
    }
  }, [googleMap, getGoogleMaps, selectedLocation, isEditing])

  // ── Draggable pin ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const showDraggable =
      isDesktop && (isEditing || isAdding) && draggablePosition

    if (!showDraggable) {
      if (draggablePinRef.current) {
        draggablePinRef.current.destroy()
        draggablePinRef.current = null
      }
      return
    }

    const google = getGoogleMaps()

    if (!draggablePinRef.current) {
      // Create a new draggable pin
      draggablePinRef.current = createDraggablePin(
        google,
        googleMap,
        { lat: draggablePosition.lat, lng: draggablePosition.lng },
        {
          isAdding,
          onDragStart: () => {
            isDraggingRef.current = true
          },
          onDragEnd: (newPosition) => {
            isDraggingRef.current = false
            dispatch(updatePosition(newPosition))
          },
        },
      )
    } else {
      // Only update position if it changed externally (e.g. form field edit)
      // and the user is not currently dragging the pin
      if (!isDraggingRef.current) {
        const current = draggablePinRef.current.getPosition()
        const latChanged =
          Math.abs(current.lat() - draggablePosition.lat) > 1e-9
        const lngChanged =
          Math.abs(current.lng() - draggablePosition.lng) > 1e-9
        if (latChanged || lngChanged) {
          draggablePinRef.current.updatePosition(
            draggablePosition.lat,
            draggablePosition.lng,
          )
        }
      }

      // Ensure it's on the right map
      if (draggablePinRef.current.getMap() !== googleMap) {
        draggablePinRef.current.setMap(googleMap)
      }
    }

    return () => {
      if (draggablePinRef.current) {
        draggablePinRef.current.destroy()
        draggablePinRef.current = null
      }
    }
  }, [
    googleMap,
    getGoogleMaps,
    isDesktop,
    isEditing,
    isAdding,
    draggablePosition,
    dispatch,
  ])

  return null
}

export default PinMarkers
