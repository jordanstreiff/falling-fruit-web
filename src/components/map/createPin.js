import { theme } from '../ui/GlobalStyle'

const Z_INDEX = {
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

/**
 * Pin colors derived from the app theme.
 *
 * - Viewing (selected, not editing): blue
 * - Editing an existing location:    orange
 * - Adding a new location:           blue
 */
const PIN_COLORS = {
  selected: theme.blue,
  editing: theme.orange,
  adding: theme.blue,
}

const getSelectedPinIcon = (google, isEditing) => ({
  url: pinSvgDataUri(isEditing ? PIN_COLORS.editing : PIN_COLORS.selected),
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})

const getDraggablePinIcon = (google, isAdding) => ({
  url: pinSvgDataUri(isAdding ? PIN_COLORS.adding : PIN_COLORS.editing),
  scaledSize: new google.Size(57, 57),
  anchor: new google.Point(28, 52),
})

/**
 * Creates a static selected-location pin marker.
 * Uses the blue pin color normally, and orange when editing.
 *
 * @param {object} google - Google Maps API object
 * @param {google.maps.Map} map - The map instance
 * @param {{ lat: number, lng: number }} position
 * @param {{ isEditing: boolean }} options
 * @returns {google.maps.Marker}
 */
export const createSelectedPin = (
  google,
  map,
  position,
  { isEditing = false } = {},
) => {
  const marker = new google.Marker({
    position,
    map,
    icon: getSelectedPinIcon(google, isEditing),
    zIndex: Z_INDEX.SELECTED,
    clickable: false,
  })

  marker._isEditing = isEditing

  marker.updateEditingState = function (newIsEditing) {
    this._isEditing = newIsEditing
    this.setIcon(getSelectedPinIcon(google, newIsEditing))
  }

  marker.updatePosition = function (lat, lng) {
    this.setPosition({ lat, lng })
  }

  return marker
}

/**
 * Creates a draggable editing pin marker.
 * Used on desktop when adding or editing a location.
 *
 * Fires onDrag(position) continuously while dragging.
 * Fires onDragEnd(position) when the drag is complete.
 *
 * @param {object} google - Google Maps API object
 * @param {google.maps.Map} map - The map instance
 * @param {{ lat: number, lng: number }} position
 * @param {{ isAdding: boolean, onDrag: function, onDragEnd: function }} options
 * @returns {google.maps.Marker}
 */
export const createDraggablePin = (
  google,
  map,
  position,
  { isAdding = false, onDrag, onDragEnd } = {},
) => {
  const marker = new google.Marker({
    position,
    map,
    icon: getDraggablePinIcon(google, isAdding),
    zIndex: Z_INDEX.DRAGGABLE,
    draggable: true,
    cursor: 'grab',
  })

  marker._isAdding = isAdding
  marker._dragListener = null
  marker._dragEndListener = null

  if (onDrag) {
    marker._dragListener = google.event.addListener(marker, 'drag', (e) => {
      onDrag({ lat: e.latLng.lat(), lng: e.latLng.lng() })
    })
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
