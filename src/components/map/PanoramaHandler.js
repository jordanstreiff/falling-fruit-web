import { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'

import { setPanoramaReady } from '../../redux/mapSlice'
import { fetchLocations } from '../../redux/viewChange'
import { setPanoramaCenter } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'

const METRES_100_IN_LAT_DEG = 100 / 111_320

const metres100InLngDeg = (lat) =>
  100 / (111_320 * Math.cos((lat * Math.PI) / 180))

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
 * Listens for the Google Street View panorama becoming visible (whether opened
 * by OpenStreetView, by the pegman, or any other means) and:
 *   - dispatches setPanoramaReady(true/false)
 *   - dispatches setPanoramaCenter so fetchLocations uses the panorama position
 *   - re-fetches locations when the user walks far enough
 *
 * It does NOT open street view itself — that is OpenStreetView's job.
 */
const PanoramaHandler = () => {
  const dispatch = useDispatch()

  const { googleMap, getGoogleMaps } = useSelector((state) => state.map)
  const googleMaps = getGoogleMaps ? getGoogleMaps() : null

  const visibleListenerRef = useRef(null)
  const positionListenerRef = useRef(null)
  const lastFetchedBoundsRef = useRef(null)

  // Attach / re-attach the visible_changed listener whenever the map or
  // googleMaps API reference changes.
  useEffect(() => {
    if (!googleMap || !googleMaps) {
      return
    }

    const panorama = googleMap.getStreetView()

    // ── helpers ──────────────────────────────────────────────────────────────

    const attachPositionListener = () => {
      if (positionListenerRef.current) {
        googleMaps.event.removeListener(positionListenerRef.current)
        positionListenerRef.current = null
      }

      lastFetchedBoundsRef.current = null

      // Set initial center and kick off first fetch.
      const pos = panorama.getPosition()
      if (pos) {
        const initialCenter = { lat: pos.lat(), lng: pos.lng() }
        dispatch(setPanoramaCenter(initialCenter))
        dispatch(fetchLocations())
      }

      const handlePositionChanged = throttle(() => {
        const p = panorama.getPosition()
        if (!p) {
          return
        }
        const newCenter = { lat: p.lat(), lng: p.lng() }
        dispatch(setPanoramaCenter(newCenter))

        if (
          !centerIsWithinSafeBounds(newCenter, lastFetchedBoundsRef.current)
        ) {
          const FETCH_RADIUS_METRES = 500
          const METRES_PER_LAT_DEG = 111_320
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
    }

    const detachPositionListener = () => {
      if (positionListenerRef.current) {
        googleMaps.event.removeListener(positionListenerRef.current)
        positionListenerRef.current = null
      }
      lastFetchedBoundsRef.current = null
    }

    // ── visible_changed ───────────────────────────────────────────────────────

    const handleVisibleChanged = () => {
      const isVisible = panorama.getVisible()

      if (isVisible) {
        dispatch(setPanoramaReady(true))
        attachPositionListener()
      } else {
        dispatch(setPanoramaReady(false))
        dispatch(setPanoramaCenter(null))
        detachPositionListener()
      }
    }

    // Remove any previous listener before adding a new one.
    if (visibleListenerRef.current) {
      googleMaps.event.removeListener(visibleListenerRef.current)
    }
    visibleListenerRef.current = googleMaps.event.addListener(
      panorama,
      'visible_changed',
      handleVisibleChanged,
    )

    // If the panorama is already visible when we mount (e.g. hot-reload),
    // treat it as an open event.
    if (panorama.getVisible()) {
      dispatch(setPanoramaReady(true))
      attachPositionListener()
    }

    return () => {
      if (visibleListenerRef.current) {
        googleMaps.event.removeListener(visibleListenerRef.current)
        visibleListenerRef.current = null
      }
      detachPositionListener()
    }
  }, [googleMap, googleMaps, dispatch]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

export default PanoramaHandler
