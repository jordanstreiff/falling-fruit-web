import { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'

import {
  closeStreetView,
  openStreetView,
  setPanoramaCenter,
  setPanoramaReady,
} from '../../redux/panoramaSlice'
import { fetchLocations } from '../../redux/viewChange'
import throttle from '../../utils/throttle'

const FETCH_RADIUS_METRES = 500
const METRES_PER_LAT_DEG = 111_320
const METRES_100_IN_LAT_DEG = 100 / METRES_PER_LAT_DEG

const metres100InLngDeg = (lat) =>
  100 / (METRES_PER_LAT_DEG * Math.cos((lat * Math.PI) / 180))

const centerIsWithinSafeBounds = (center, bounds) => {
  if (!bounds) {
    return false
  }
  const latMargin = METRES_100_IN_LAT_DEG
  const lngMargin = metres100InLngDeg(center.lat)

  return (
    center.lat >= bounds.south + latMargin &&
    center.lat <= bounds.north - latMargin &&
    center.lng >= bounds.west + lngMargin &&
    center.lng <= bounds.east - lngMargin
  )
}

/**
 * Listens to Google Street View panorama events and keeps Redux in sync.
 *
 * Handles:
 *  - visible_changed → openStreetView / closeStreetView (covers the pegman case)
 *  - position_changed → setPanoramaCenter + fetchLocations when needed
 *
 * Intentionally deferred for later:
 *  - Initial heading / POV setup
 *  - No-panorama error handling
 */
const PanoramaEvents = () => {
  const dispatch = useDispatch()

  const { googleMap, getGoogleMaps } = useSelector((state) => state.map)
  const googleMaps = getGoogleMaps ? getGoogleMaps() : null

  const visibleListenerRef = useRef(null)
  const positionListenerRef = useRef(null)
  const lastFetchedBoundsRef = useRef(null)

  useEffect(() => {
    if (!googleMap || !googleMaps) {
      return
    }

    const panorama = googleMap.getStreetView()

    // --- visible_changed ---
    visibleListenerRef.current = googleMaps.event.addListener(
      panorama,
      'visible_changed',
      () => {
        if (panorama.getVisible()) {
          const pos = panorama.getPosition()
          if (pos) {
            const center = { lat: pos.lat(), lng: pos.lng() }
            dispatch(setPanoramaCenter(center))
            lastFetchedBoundsRef.current = null
            dispatch(fetchLocations())
          }
          dispatch(openStreetView())
          dispatch(setPanoramaReady(true))
        } else {
          dispatch(closeStreetView())
          dispatch(setPanoramaCenter(null))
          dispatch(setPanoramaReady(false))
          lastFetchedBoundsRef.current = null
        }
      },
    )

    // --- position_changed ---
    const handlePositionChanged = throttle(() => {
      const pos = panorama.getPosition()
      if (!pos) {
        return
      }
      const newCenter = { lat: pos.lat(), lng: pos.lng() }

      dispatch(setPanoramaCenter(newCenter))

      if (!centerIsWithinSafeBounds(newCenter, lastFetchedBoundsRef.current)) {
        const latDelta = FETCH_RADIUS_METRES / METRES_PER_LAT_DEG
        const lngDelta =
          FETCH_RADIUS_METRES /
          (METRES_PER_LAT_DEG * Math.cos((newCenter.lat * Math.PI) / 180))

        lastFetchedBoundsRef.current = {
          north: newCenter.lat + latDelta,
          south: newCenter.lat - latDelta,
          east: newCenter.lng + lngDelta,
          west: newCenter.lng - lngDelta,
        }
        dispatch(fetchLocations())
      }
    }, 1000)

    positionListenerRef.current = googleMaps.event.addListener(
      panorama,
      'position_changed',
      handlePositionChanged,
    )

    return () => {
      if (visibleListenerRef.current) {
        googleMaps.event.removeListener(visibleListenerRef.current)
        visibleListenerRef.current = null
      }
      if (positionListenerRef.current) {
        googleMaps.event.removeListener(positionListenerRef.current)
        positionListenerRef.current = null
      }
    }
  }, [googleMap, googleMaps, dispatch])

  return null
}

export default PanoramaEvents
