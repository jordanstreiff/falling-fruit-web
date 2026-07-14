import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'

import { fetchFilterCounts } from '../../redux/filterSlice'
import { setPanoramaReady } from '../../redux/mapSlice'
import { addLocationWithoutPanorama } from '../../redux/miscSlice'
import { fetchLocations } from '../../redux/viewChange'
import { updateLastMapView } from '../../redux/viewportSlice'
import throttle from '../../utils/throttle'
import { useAppHistory } from '../../utils/useAppHistory'
import { createSelectedPinMarker } from './createMarker'

/**
 * PanoramaHandler
 *
 * Responsibilities:
 *  - Initialise / tear down the Google Street View panorama.
 *  - Place a selected-pin marker on the panorama at the current location.
 *  - Dispatch setPanoramaReady(true) once the panorama projection is available,
 *    so that other components (e.g. a marker layer) know they can safely attach
 *    overlays to it.
 *  - Keep the browser URL and Redux viewport in sync as the user moves through
 *    Street View.
 *  - Does NOT create or manage regular location markers (that is handled by
 *    LocationMarkers).
 */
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

    dispatch(setPanoramaReady(false))
  }

  const connect = async () => {
    if (!showStreetView || !googleMap || !googleMaps || !location) {
      return
    }

    // Stamp this attempt so we can detect if it's been superseded.
    connectIdRef.current += 1
    const myConnectId = connectIdRef.current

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

    // Place a pin at the selected location on the panorama.
    removeSelectedPin()
    selectedPinRef.current = createSelectedPinMarker(
      googleMaps,
      panorama,
      location,
    )

    // Signal to the rest of the app that the panorama is ready.
    dispatch(setPanoramaReady(true))

    // Throttled handler: keep URL and Redux viewport in sync as the user
    // navigates through Street View.
    const handlePositionChanged = throttle(() => {
      const pos = panorama.getPosition()
      if (!pos) {
        return
      }
      const newCenter = { lat: pos.lat(), lng: pos.lng() }
      const zoom = googleMap.getZoom()
      const bounds = googleMap.getBounds()?.toJSON()
      const width = googleMap.getDiv().offsetWidth
      const height = googleMap.getDiv().offsetHeight
      const newView = { center: newCenter, zoom, bounds, width, height }

      dispatch(updateLastMapView(newView))
      dispatch(fetchLocations())
      dispatch(fetchFilterCounts())
      historyRef.current.syncViewToBrowserUrl(newView)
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
      disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStreetView, googleMap, googleMaps, location])

  return null
}

export default PanoramaHandler
