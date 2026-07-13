// Icon config for map/panorama dot markers and the selected-location pin.

export const getMarkerIcon = (google, isSaved) => ({
  url: isSaved ? '/saved_location_dot.svg' : '/location_blue_dot.svg',
  anchor: new google.Point(8, 8),
  scaledSize: new google.Size(16, 16),
})

// The orange "here" pin drawn above the selected location's dot in Street View.
// Anchored at the tip so it floats above the dot.
export const getSelectedPinIcon = (google) => ({
  url: '/selected_location_pin.svg',
  scaledSize: new google.Size(48, 48),
  anchor: new google.Point(24, 44),
})
