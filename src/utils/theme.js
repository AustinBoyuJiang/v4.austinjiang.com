// Theme utility functions

// The CSS custom properties for a theme's colours. The build also writes these
// onto the pre-rendered <html>, so the page is in its theme before any script runs.
export const getThemeVariables = (colors) => {
  if (!colors) return {}

  const vars = {
    // Legacy variables for backward compatibility
    '--primary-blue': colors.primary,
    '--accent-blue': colors.accent,

    // New theme variables
    '--primary-color': colors.primary,
    '--accent-color': colors.accent,
    '--background-color': colors.background,
    '--surface-color': colors.surface,
    '--text-primary': colors.text.primary,
    '--text-secondary': colors.text.secondary,
    '--text-muted': colors.text.muted,
    '--border-color': colors.border
  }

  // Calculate derived colors
  const primaryColor = colors.primary
  const shadowOpacity = colors.background === '#ffffff' ? '0.1' : '0.3'
  const accentBgOpacity = colors.background === '#ffffff' ? '0.05' : '0.05'
  
  // Extract RGB values from hex color for rgba
  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : null
  }
  
  const primaryRgb = hexToRgb(primaryColor)
  if (primaryRgb) {
    vars['--shadow-color'] = `rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, ${shadowOpacity})`
    vars['--accent-bg-color'] = `rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, ${accentBgOpacity})`
  } else {
    // Fallback for non-hex colors
    vars['--shadow-color'] = `rgba(0, 0, 0, ${shadowOpacity})`
    vars['--accent-bg-color'] = `rgba(135, 206, 235, ${accentBgOpacity})`
  }

  return vars
}

export const applyTheme = (colors) => {
  const root = document.documentElement
  Object.entries(getThemeVariables(colors)).forEach(([name, value]) => {
    root.style.setProperty(name, value)
  })
}

export const getCurrentTheme = (settings) => {
  if (!settings?.theme?.themes || !settings?.theme?.current) return null
  
  const currentThemeKey = settings.theme.current
  return settings.theme.themes[currentThemeKey] || null
}

export const getAvailableThemes = (settings) => {
  if (!settings?.theme?.themes) return []
  
  return Object.entries(settings.theme.themes).map(([key, theme]) => ({
    key,
    name: theme.name,
    colors: theme.colors
  }))
}

export const getSortedSections = (sections) => {
  if (!sections) return []
  
  return sections
    .filter(section => section.enabled)
    .sort((a, b) => a.order - b.order)
}

export const getSectionComponent = (sectionId) => {
  const componentMap = {
    'about': 'AboutSection',
    'projects': 'ProjectsSection',
    'research': 'ResearchSection',
    'anime': 'AnimeSection',
    'posts': 'PostsSection',
    'contact': 'ContactSection'
  }
  
  return componentMap[sectionId] || null
}
