import { useSyncExternalStore } from 'react'

// Values that only exist in a browser. Pages are rendered at build time, where
// there is no window, and React has to hydrate that HTML with what the build
// saw. These hooks give the build's answer while hydrating, then the browser's.

const noSubscribe = () => () => {}

// False at build time and while hydrating, true from then on
export const useIsClient = () =>
  useSyncExternalStore(noSubscribe, () => true, () => false)

// Whether a media query matches; false at build time and while hydrating
export const useMediaQuery = (query) =>
  useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query)
      list?.addEventListener('change', onChange)
      return () => list?.removeEventListener('change', onChange)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false
  )
