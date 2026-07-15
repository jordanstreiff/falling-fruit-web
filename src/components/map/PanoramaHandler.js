import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { setPanoramaReady } from '../../redux/mapSlice'
import { addLocationWithoutPanorama } from '../../redux/miscSlice'
import { fetchLocations } from '../../redux/viewChange'
import { setPanoramaCenter } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'
import { useAppHistory } from '../../utils/useAppHistory'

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

const PanoramaHandler = () => {
  const { t } = useTranslation()
  const dispatch = useDispatch()
  const history = useAppHistory()

  const { googleMap, getGoogleMaps } = useSelector((state) => state.map)
  const googleMaps = getGoogleMaps ? getGoogleMaps() : null

  const { location, streetViewOpen: showStreetView } = useSelector(
    (state) => state.location,
  )

  // Keep a stable ref to history so the position-changed callback never needs
  // to be a reactive dependency that would re-trigger panorama setup.
  const historyRef = useRef(history)
  useEffect(() => {
    historyRef.current = history
  }, [history])

  // Refs used to clean up listeners and guard against stale async callbacks.
  const projectionListenerRef = useRef(null)
  const positionListenerRef = useRef(null)
  // Incremented each time we start a new connect() so stale async callbacks
  // can detect they've been superseded.
  const connectIdRef = useRef(0)

  // Bounds (in panorama-fetch terms) used on the most recent fetchLocations
  // call. Used to decide whether a new panorama position still falls within
  // already-fetched data.
  const lastFetchedBoundsRef = useRef(null)

  // Track whether street view is currently open so the cleanup function can
  // decide whether to fully disconnect or just clean up listeners.
  const showStreetViewRef = useRef(showStreetView)
  useEffect(() => {
    showStreetViewRef.current = showStreetView
  }, [showStreetView])

  // Track whether the panorama is already active so we can skip re-connecting
  // when only the location changes.
  const panoramaActiveRef = useRef(false)

  const disconnect = () => {
    // Remove listeners before hiding the panorama.
    if (projectionListenerRef.current && googleMaps) {
      googleMaps.event.removeListener(projectionListenerRef.current)
      projectionListenerRef.current = null
    }
    if (positionListenerRef.current && googleMaps) {
      googleMaps.event.removeListener(positionListenerRef.current)
      positionListenerRef.current = null
    }

    if (googleMap) {
      const panorama = googleMap.getStreetView()
      panorama.setVisible(false)
    }

    panoramaActiveRef.current = false
    dispatch(setPanoramaReady(false))
    // Clear the panorama center so the map viewport is restored for subsequent
    // map-mode fetches.
    dispatch(setPanoramaCenter(null))
  }

  // Cleans up listeners without hiding the panorama.
  // Used when reconnecting to a new location while staying in street view.
  const disconnectListenersOnly = () => {
    if (projectionListenerRef.current && googleMaps) {
      googleMaps.event.removeListener(projectionListenerRef.current)
      projectionListenerRef.current = null
    }
    if (positionListenerRef.current && googleMaps) {
      googleMaps.event.removeListener(positionListenerRef.current)
      positionListenerRef.current = null
    }
  }

  const connect = async () => {
    if (!showStreetView || !googleMap || !googleMaps || !location) {
      return
    }

    // Stamp this attempt so we can detect if it's been superseded.
    connectIdRef.current += 1
    const myConnectId = connectIdRef.current

    // Reset the last-fetched bounds whenever we start a fresh connection.
    lastFetchedBoundsRef.current = null

    const panorama = googleMap.getStreetView()
    panorama.setOptions({
      disableDefaultUI: true,
      enableCloseButton: false,
    })

    const panoClient = new googleMaps.StreetViewService()

    let panoData
    try {
      panoData = await panoClient.getPanorama({
        location: { lat: location.lat, lng: location.lng },
        radius: 50,
      })
    } catch (error) {
      // Bail if a newer connect/disconnect superseded us.
      if (connectIdRef.current !== myConnectId) {
        return
      }
      toast.error(
        t('error_message.api.street_view_unavailable', { id: location.id }),
      )
      dispatch(addLocationWithoutPanorama(location.id))
      history.push(`/locations/${location.id}`)
      return
    }

    // Bail if superseded while awaiting the service call.
    if (connectIdRef.current !== myConnectId) {
      return
    }

    const centerLatLng = new googleMaps.LatLng(location.lat, location.lng)
    const panoLatLng = panoData.data.location.latLng
    const heading = googleMaps.geometry.spherical.computeHeading(
      panoLatLng,
      centerLatLng,
    )

    panorama.setPosition(panoLatLng)
    panorama.setPov({ heading, pitch: 0 })
    panorama.setVisible(true)

    // Wait for the projection to become available before signalling readiness.
    await new Promise((resolve) => {
      projectionListenerRef.current = googleMaps.event.addListenerOnce(
        panorama,
        'projection_changed',
        resolve,
      )
    })

    // Bail if superseded while awaiting projection.
    if (connectIdRef.current !== myConnectId) {
      return
    }

    panoramaActiveRef.current = true
    dispatch(setPanoramaReady(true))

    // Set the initial panorama center so fetchMapLocations uses it immediately.
    const initialCenter = { lat: panoLatLng.lat(), lng: panoLatLng.lng() }
    dispatch(setPanoramaCenter(initialCenter))
    lastFetchedBoundsRef.current = null
    dispatch(fetchLocations())

    const handlePositionChanged = throttle(() => {
      const pos = panorama.getPosition()
      if (!pos) {
        return
      }
      const newCenter = { lat: pos.lat(), lng: pos.lng() }

      // Update the panorama center in the store. fetchMapLocations will use
      // this to build the correct bounding box — no map viewport is touched.
      dispatch(setPanoramaCenter(newCenter))

      // Only re-fetch when the new position moves outside the area already
      // covered by the previous fetch.
      if (!centerIsWithinSafeBounds(newCenter, lastFetchedBoundsRef.current)) {
        // Record the bounds that this fetch will cover so we can compare
        // against them on the next position change. We mirror the same radius
        // used in fetchMapLocations (500 m) expressed as a lat/lng box.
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

  useEffect(() => {
    if (showStreetView) {
      connect()
    } else {
      disconnect()
    }

    return () => {
      if (showStreetViewRef.current) {
        disconnectListenersOnly()
      } else {
        disconnect()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStreetView, googleMap, googleMaps, location])

  return null
}

export default PanoramaHandler
