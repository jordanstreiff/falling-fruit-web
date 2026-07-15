import { theme } from '../ui/GlobalStyle'

const Z_INDEX = {
  GHOST: 9,
  SELECTED: 10,
  DRAGGABLE: 11,
}

/**
 * Generates a data URI for the shared map pin SVG with a given fill color.
 *
 * @param {string} color - Any valid CSS color string (hex, rgb, named, etc.)
 * @returns {string} A data URI string usable as an image src or icon URL.
 */
const pinSvgDataUri = (color) => {
  const svg = `<svg width="48" height="48" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path fill="${color}" d="M12 2C7.589 2 4 5.589 4 9.995 3.971 16.44 11.696 21.784 12 22c0 0 8.029-5.56 8-12 0-4.411-3.589-8-8-8zm0 12c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4z"/>
</svg>`
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`
}

const getSelectedPinIcon = (google) => ({
  url: pinSvgDataUri(theme.orange),
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})

const getGhostPinIcon = (google) => ({
  url: pinSvgDataUri(theme.transparentOrange),
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})

const getDraggablePinIcon = (google, isAdding) => ({
  url: pinSvgDataUri(isAdding ? theme.blue : theme.orange),
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})

/**
 * Creates a static selected-location pin marker (always solid orange).
 *
 * @param {object} google - Google Maps API object
 * @param {google.maps.Map} map - The map instance
 * @param {{ lat: number, lng: number }} position
 * @returns {google.maps.Marker}
 */
export const createSelectedPin = (google, map, position) => {
  const marker = new google.Marker({
    position,
    map,
    icon: getSelectedPinIcon(google),
    zIndex: Z_INDEX.SELECTED,
    clickable: false,
    draggable: false,
    cursor: 'pointer',
  })

  marker._dragStartListener = null
  marker._dragListener = null
  marker._dragEndListener = null

  marker.updatePosition = function (lat, lng) {
    this.setPosition({ lat, lng })
  }

  marker.enableDragging = function ({ onDragStart, onDragEnd } = {}) {
    this.setDraggable(true)
    this.setCursor('grab')
    this.setZIndex(Z_INDEX.DRAGGABLE)

    if (onDragStart) {
      this._dragStartListener = google.event.addListener(
        this,
        'dragstart',
        onDragStart,
      )
    }

    if (onDragEnd) {
      this._dragEndListener = google.event.addListener(this, 'dragend', (e) => {
        onDragEnd({ lat: e.latLng.lat(), lng: e.latLng.lng() })
      })
    }
  }

  /** Remove drag listeners and make the marker static again. */
  marker.disableDragging = function () {
    if (this._dragStartListener) {
      google.event.removeListener(this._dragStartListener)
      this._dragStartListener = null
    }
    if (this._dragEndListener) {
      google.event.removeListener(this._dragEndListener)
      this._dragEndListener = null
    }
    this.setDraggable(false)
    this.setCursor('pointer')
    this.setZIndex(Z_INDEX.SELECTED)
  }

  return marker
}

/**
 * Creates a static ghost pin rendered behind the draggable selected pin
 * to show the original position while editing.
 *
 * @param {object} google - Google Maps API object
 * @param {google.maps.Map} map - The map instance
 * @param {{ lat: number, lng: number }} position
 * @returns {google.maps.Marker}
 */
export const createGhostPin = (google, map, position) => {
  const marker = new google.Marker({
    position,
    map,
    icon: getGhostPinIcon(google),
    zIndex: Z_INDEX.GHOST,
    clickable: false,
    draggable: false,
  })

  marker.updatePosition = function (lat, lng) {
    this.setPosition({ lat, lng })
  }

  return marker
}

export const createDraggablePin = (
  google,
  map,
  position,
  { onDragStart, onDragEnd } = {},
) => {
  const marker = new google.Marker({
    position,
    map,
    icon: getDraggablePinIcon(google, true),
    zIndex: Z_INDEX.DRAGGABLE,
    draggable: true,
    cursor: 'grab',
  })

  marker._dragStartListener = null
  marker._dragEndListener = null

  if (onDragStart) {
    marker._dragStartListener = google.event.addListener(
      marker,
      'dragstart',
      onDragStart,
    )
  }

  if (onDragEnd) {
    marker._dragEndListener = google.event.addListener(
      marker,
      'dragend',
      (e) => {
        onDragEnd({ lat: e.latLng.lat(), lng: e.latLng.lng() })
      },
    )
  }

  marker.updatePosition = function (lat, lng) {
    this.setPosition({ lat, lng })
  }

  marker.destroy = function () {
    if (this._dragStartListener) {
      google.event.removeListener(this._dragStartListener)
      this._dragStartListener = null
    }
    if (this._dragListener) {
      google.event.removeListener(this._dragListener)
      this._dragListener = null
    }
    if (this._dragEndListener) {
      google.event.removeListener(this._dragEndListener)
      this._dragEndListener = null
    }
    this.setMap(null)
  }

  return marker
}
