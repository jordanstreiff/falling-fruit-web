import { MapType } from '../../constants/settings'
import { getDisplayLabel } from '../../utils/getDisplayLabel'
import { theme } from '../ui/GlobalStyle'

// Shared marker + label rendering used by both the map (LocationMarkers) and
// the Street View panorama (PanoramaHandler), so both look identical.

export const Z_INDEX = {
  SAVED: 2,
  DEFAULT: 1,
}

const escapeHtml = (text) => {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

const formatLabelHtml = (labelData, selectedTypes) =>
  labelData
    .map((item) => {
      const escapedText = escapeHtml(item.text)
      const content = item.isScientific ? `<i>${escapedText}</i>` : escapedText
      const isSelected = selectedTypes.includes(item.typeId)
      const opacity = isSelected ? '1.0' : '0.5'
      return `<span data-type-id="${item.typeId}" style="opacity: ${opacity}">${content}</span>`
    })
    .join('<br>')

const createTextShadow = (color, size = 1, times = 1) => {
  const shadows = []
  for (let i = 0; i < times; i++) {
    shadows.push(`0px 0px ${size}px ${color}`)
  }
  return shadows.join(', ')
}

const getLabelStyleConfig = (mapType) => {
  const configs = {
    [MapType.Hybrid]: {
      fontWeight: 500,
      color: theme.background,
      textShadow: createTextShadow(theme.headerText, 2, 5),
      backgroundColor: 'unset',
    },
  }

  return (
    configs[mapType] || {
      fontWeight: 500,
      color: theme.secondaryText,
      textShadow: createTextShadow(theme.background, 2, 10),
      backgroundColor: 'unset',
    }
  )
}

const setLabelTextStyle = (div, mapType) => {
  const config = getLabelStyleConfig(mapType)
  Object.keys(config).forEach((key) => {
    div.style[key] = config[key]
  })
}

const createBaseLabelDiv = (isSaved) => {
  const div = document.createElement('div')
  div.style.position = 'absolute'
  div.style.padding = '4px 8px'
  div.style.fontSize = '12px'
  div.style.pointerEvents = 'none'
  div.style.marginTop = '5px'
  div.style.textAlign = 'center'
  div.style.display = 'block'
  div.style.zIndex = isSaved ? Z_INDEX.SAVED : Z_INDEX.DEFAULT
  return div
}

// Create an OverlayView label for a location. `mapOrPanorama` may be a Map or a
// StreetViewPanorama; OverlayView supports both and projects accordingly.
// Callers must ensure the projection is ready before calling this (e.g. by
// waiting for the `projection_changed` event) so that `draw` can always project
// immediately without a defensive guard.
const createLabel = (
  google,
  mapOrPanorama,
  location,
  labelData,
  selectedTypes,
  isHovered,
  mapType,
  isSaved,
) => {
  const label = new google.OverlayView()
  label.position = new google.LatLng(location.lat, location.lng)
  label.labelData = labelData
  label.selectedTypes = selectedTypes
  label.locationId = location.id
  label.overlayLayerPane = null
  label.overlayMouseTargetPane = null
  label.isHovered = isHovered
  label.mapType = mapType
  label.isSaved = isSaved

  label.onAdd = function () {
    const div = createBaseLabelDiv(this.isSaved)
    setLabelTextStyle(div, this.mapType)
    div.innerHTML = formatLabelHtml(this.labelData, this.selectedTypes)

    this.div = div
    const panes = this.getPanes()
    this.overlayLayerPane = panes.overlayLayer
    this.overlayMouseTargetPane = panes.overlayMouseTarget
    const targetPane = this.isHovered
      ? this.overlayMouseTargetPane
      : this.overlayLayerPane
    targetPane.appendChild(div)
  }

  label.draw = function () {
    const projection = this.getProjection()
    const position = projection.fromLatLngToDivPixel(this.position)

    const div = this.div
    div.style.left = `${position.x}px`
    div.style.top = `${position.y}px`
    div.style.transform = 'translate(-50%, 0)'
  }

  label.onRemove = function () {
    if (this.div) {
      this.div.parentNode.removeChild(this.div)
      this.div = null
    }
  }

  label.moveToPane = function (isHovered) {
    if (!this.div || !this.overlayLayerPane || !this.overlayMouseTargetPane) {
      return
    }
    const targetPane = isHovered
      ? this.overlayMouseTargetPane
      : this.overlayLayerPane
    if (this.div.parentNode !== targetPane) {
      targetPane.appendChild(this.div)
    }
  }

  label.updateStyle = function (mapType) {
    if (!this.div) {
      return
    }
    this.mapType = mapType
    setLabelTextStyle(this.div, mapType)
  }

  label.updatePosition = function (google, lat, lng) {
    this.position = new google.LatLng(lat, lng)
    this.draw()
  }

  label.updateLabelData = function (newLabelData, newSelectedTypes) {
    this.labelData = newLabelData
    this.selectedTypes = newSelectedTypes
    if (!this.div) {
      return
    }
    const newHtml = formatLabelHtml(newLabelData, newSelectedTypes)
    this.div.innerHTML = newHtml
  }

  label.setMap(mapOrPanorama)
  return label
}

// Higher-level label factory. Builds labelData from the location's type_ids
// using typesAccess, then delegates to createLabel. Returns null if the
// location has no displayable label data.
export const createLocationLabel = (
  google,
  mapOrPanorama,
  location,
  typesAccess,
  selectedTypes,
  isHovered,
  mapType,
) => {
  const isSaved = Boolean(location.in_list)
  const labelData = (location.type_ids || [])
    .map((id) => getDisplayLabel(typesAccess, id))
    .filter(Boolean)

  if (labelData.length === 0) {
    return null
  }

  return createLabel(
    google,
    mapOrPanorama,
    location,
    labelData,
    selectedTypes,
    isHovered,
    mapType,
    isSaved,
  )
}

export const getMarkerIcon = (google, isSaved) => ({
  url: isSaved ? '/saved_location_dot.svg' : '/location_blue_dot.svg',
  anchor: new google.Point(8, 8),
  scaledSize: new google.Size(16, 16),
})

// The orange "here" pin drawn above the selected location's dot. Uses the same
// boxicons Map glyph (in theme.orange) as the map's MapPin in Pins.js, anchored
// at the tip so it floats above the dot.
const getSelectedPinIcon = (google) => ({
  url: '/selected_location_pin.svg',
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})

// Creates a standard dot marker for a location and attaches it to
// `mapOrPanorama`. Pass `optimized: true` only for large location sets on the
// map (not the panorama).
// The returned marker has an `updateSavedState(isSaved, markerData)` method
// that updates the icon, z-index, and the associated label's saved state.
export const createLocationMarker = (
  google,
  mapOrPanorama,
  location,
  { optimized = false } = {},
) => {
  const isSaved = Boolean(location.in_list)
  const marker = new google.Marker({
    position: { lat: location.lat, lng: location.lng },
    map: mapOrPanorama,
    optimized,
    icon: getMarkerIcon(google, isSaved),
    zIndex: isSaved ? Z_INDEX.SAVED : Z_INDEX.DEFAULT,
  })

  // Updates the marker icon, z-index, and the associated label's saved state.
  // `markerData` is the entry stored in LocationMarkers' markersRef map.
  marker.updateSavedState = function (newIsSaved, markerData) {
    this.setIcon(getMarkerIcon(google, newIsSaved))
    this.setZIndex(newIsSaved ? Z_INDEX.SAVED : Z_INDEX.DEFAULT)
    markerData.isSaved = newIsSaved
    if (markerData.label && markerData.label.div) {
      markerData.label.div.style.zIndex = newIsSaved
        ? Z_INDEX.SAVED
        : Z_INDEX.DEFAULT
      markerData.label.isSaved = newIsSaved
    }
  }

  return marker
}

// Creates the orange "here" pin for the selected location and attaches it to
// `mapOrPanorama`.
export const createSelectedPinMarker = (google, mapOrPanorama, location) =>
  new google.Marker({
    position: { lat: location.lat, lng: location.lng },
    map: mapOrPanorama,
    icon: getSelectedPinIcon(google),
    zIndex: Z_INDEX.SAVED + 1,
  })
