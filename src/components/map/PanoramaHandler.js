import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { setPanoramaReady } from '../../redux/mapSlice'
import { addLocationWithoutPanorama } from '../../redux/miscSlice'
import { fetchLocations } from '../../redux/viewChange'
import { updateLastMapView } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'
import { useAppHistory } from '../../utils/useAppHistory'
import { createSelectedPinMarker } from './createMarker'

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
  const selectedPinRef = useRef(null)
  // Incremented each time we start a new connect() so stale async callbacks
  // can detect they've been superseded.
  const connectIdRef = useRef(0)

  // Bounds used on the most recent fetchLocations call. Used to decide whether
  // a new panorama position still falls within already-fetched data.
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

  const removeSelectedPin = () => {
    if (selectedPinRef.current) {
      selectedPinRef.current.setMap(null)
      selectedPinRef.current = null
    }
  }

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

    removeSelectedPin()

    if (googleMap) {
      const panorama = googleMap.getStreetView()
      panorama.setVisible(false)
    }

    panoramaActiveRef.current = false
    dispatch(setPanoramaReady(false))
  }

  // Cleans up listeners and the selected pin without hiding the panorama.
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

    removeSelectedPin()
  }

  // Moves the selected pin to the new location without touching the panorama
  // camera or re-fetching panorama data. Used when switching locations while
  // already in street view.
  const movePin = () => {
    if (!googleMap || !googleMaps || !location) {
      return
    }

    const panorama = googleMap.getStreetView()

    removeSelectedPin()
    selectedPinRef.current = createSelectedPinMarker(
      googleMaps,
      panorama,
      location,
    )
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

    removeSelectedPin()
    selectedPinRef.current = createSelectedPinMarker(
      googleMaps,
      panorama,
      location,
    )

    panoramaActiveRef.current = true
    dispatch(setPanoramaReady(true))

    const handlePositionChanged = throttle(() => {
      const pos = panorama.getPosition()
      if (!pos) {
        return
      }
      const newCenter = { lat: pos.lat(), lng: pos.lng() }
      const zoom = googleMap.getZoom()

      // Always compute fresh bounds from the current map viewport so that
      // updateLastMapView (used for marker label filtering) stays accurate.
      const mapBounds = googleMap.getBounds()
      let bounds
      if (mapBounds) {
        const ne = mapBounds.getNorthEast()
        const sw = mapBounds.getSouthWest()
        const latSpan = (ne.lat() - sw.lat()) / 2
        const lngSpan = (ne.lng() - sw.lng()) / 2
        bounds = {
          north: newCenter.lat + latSpan,
          south: newCenter.lat - latSpan,
          east: newCenter.lng + lngSpan,
          west: newCenter.lng - lngSpan,
        }
      }

      const width = googleMap.getDiv().offsetWidth
      const height = googleMap.getDiv().offsetHeight
      const newView = { center: newCenter, zoom, bounds, width, height }

      // Always update the viewport so marker labels react to the new position.
      dispatch(updateLastMapView(newView))
      historyRef.current.syncViewToBrowserUrl(newView)

      // Only re-fetch locations when the new position is no longer safely
      // covered by the bounds used on the previous fetch (i.e. the existing
      // data may be missing locations within 100 m of the new position).
      if (!centerIsWithinSafeBounds(newCenter, lastFetchedBoundsRef.current)) {
        lastFetchedBoundsRef.current = bounds ?? null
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
      if (panoramaActiveRef.current) {
        // Panorama is already open — just move the pin to the new location
        // without re-fetching panorama data or repositioning the camera.
        movePin()
      } else {
        connect()
      }
    } else {
      disconnect()
    }

    return () => {
      // If street view is still open (e.g. navigating to a different location
      // while staying in panorama mode), only clean up listeners and the
      // selected pin — do NOT hide the panorama. This prevents the panorama
      // from closing and reopening when clicking a location marker in street
      // view.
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
