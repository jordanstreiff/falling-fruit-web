import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'

import { updatePosition } from '../../redux/locationSlice'
import {
  createDraggablePin,
  createGhostPin,
  createSelectedPin,
} from './createPinMarker'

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

  // Only used for the isAdding blue-pin case
  const [draggablePosition, setDraggablePosition] = useState(
    isDesktop ? position : null,
  )

  useEffect(() => {
    setDraggablePosition(isDesktop ? position : null)
  }, [position, isDesktop])

  const selectedPinRef = useRef(null)
  const ghostPinRef = useRef(null)
  const draggablePinRef = useRef(null)
  const isDraggingRef = useRef(false)

  // ── Selected pin (always solid orange; becomes draggable while editing) ───
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()

    if (!selectedLocation) {
      if (selectedPinRef.current) {
        selectedPinRef.current.disableDragging()
        selectedPinRef.current.setMap(null)
        selectedPinRef.current = null
      }
      return
    }

    if (!selectedPinRef.current) {
      // Create a new selected pin (solid orange, static)
      selectedPinRef.current = createSelectedPin(google, googleMap, {
        lat: selectedLocation.lat,
        lng: selectedLocation.lng,
      })
    } else {
      // Update position only when not being dragged
      if (!isDraggingRef.current) {
        selectedPinRef.current.updatePosition(
          selectedLocation.lat,
          selectedLocation.lng,
        )
      }

      // Ensure it's on the right map (e.g. after panorama toggle)
      if (selectedPinRef.current.getMap() !== googleMap) {
        selectedPinRef.current.setMap(googleMap)
      }
    }

    // ── Enable / disable dragging based on isEditing ──────────────────────
    if (isDesktop && isEditing) {
      selectedPinRef.current.enableDragging({
        onDragStart: () => {
          isDraggingRef.current = true
        },
        onDragEnd: (newPosition) => {
          isDraggingRef.current = false
          dispatch(updatePosition(newPosition))
          // Keep ghost pin in place (it marks the original position)
        },
      })
    } else {
      selectedPinRef.current.disableDragging()
    }

    return () => {
      if (selectedPinRef.current) {
        selectedPinRef.current.disableDragging()
        selectedPinRef.current.setMap(null)
        selectedPinRef.current = null
      }
    }
  }, [
    googleMap,
    getGoogleMaps,
    selectedLocation,
    isEditing,
    isDesktop,
    dispatch,
  ])

  // ── Ghost pin (transparent orange, static, shown behind selected pin while editing) ──
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const showGhost = isDesktop && isEditing && selectedLocation

    if (!showGhost) {
      if (ghostPinRef.current) {
        ghostPinRef.current.setMap(null)
        ghostPinRef.current = null
      }
      return
    }

    if (!ghostPinRef.current) {
      // Stamp the ghost at the current (pre-drag) position
      ghostPinRef.current = createGhostPin(google, googleMap, {
        lat: selectedLocation.lat,
        lng: selectedLocation.lng,
      })
    } else {
      // Ensure it's on the right map
      if (ghostPinRef.current.getMap() !== googleMap) {
        ghostPinRef.current.setMap(googleMap)
      }
    }

    return () => {
      if (ghostPinRef.current) {
        ghostPinRef.current.setMap(null)
        ghostPinRef.current = null
      }
    }
    // Intentionally omit selectedLocation from deps so the ghost stays fixed
    // at the position it was created at when editing began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleMap, getGoogleMaps, isDesktop, isEditing])

  // ── Draggable adding pin (blue, only when isAdding and no selected pin) ──
  useEffect(() => {
    if (!googleMap || !getGoogleMaps) {
      return
    }

    const google = getGoogleMaps()
    const showDraggable = isDesktop && isAdding && draggablePosition

    if (!showDraggable) {
      if (draggablePinRef.current) {
        draggablePinRef.current.destroy()
        draggablePinRef.current = null
      }
      return
    }

    if (!draggablePinRef.current) {
      draggablePinRef.current = createDraggablePin(
        google,
        googleMap,
        { lat: draggablePosition.lat, lng: draggablePosition.lng },
        {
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
      // Only update position if changed externally and not currently dragging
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
    isAdding,
    draggablePosition,
    dispatch,
  ])

  return null
}

export default PinMarkers
