import { useState, useEffect } from 'react'

// The site's data (public/data/*.json). A built page carries it inline, written
// there by scripts/prerender.js, so it renders without waiting on any request.
// The dev server's page has none and fetches it once, shared by every caller.
const DATA_ELEMENT_ID = 'site-data'

const EMPTY_DATA = {
  profile: null,
  projects: [],
  research: null,
  posts: [],
  anime: [],
  settings: null,
  loading: true,
  error: null
}

let siteData = null
let pendingLoad = null

const readEmbeddedData = () => {
  if (typeof document === 'undefined') return null
  const element = document.getElementById(DATA_ELEMENT_ID)
  if (!element) return null
  try {
    return JSON.parse(element.textContent)
  } catch (error) {
    console.error('Error reading embedded data:', error)
    return null
  }
}

// The page path the embedded data was rendered for, or null on the dev server
export const getPrerenderedPath = () => {
  siteData ??= readEmbeddedData()
  return siteData?.path ?? null
}

// Used by the build-time render, which has no page to read from
export const setSiteData = (data) => {
  siteData = data
}

// Markdown files rendered to HTML at build time, keyed by file path. The build
// passes them in; a hydrating page reads them back out of its own HTML, so the
// text isn't shipped twice.
const prerenderedMarkdown = new Map()

export const setPrerenderedMarkdown = (file, html) => {
  prerenderedMarkdown.set(file, html)
}

export const getPrerenderedMarkdown = (file) => prerenderedMarkdown.get(file)

// Call before hydrating, while the DOM is still the server's HTML
export const collectPrerenderedMarkdown = () => {
  document.querySelectorAll('[data-markdown]').forEach(element => {
    prerenderedMarkdown.set(element.dataset.markdown, element.innerHTML)
  })
}

const toState = (data) => ({
  profile: data.profile,
  projects: data.projects,
  research: data.research,
  posts: data.posts,
  anime: data.anime,
  settings: data.settings,
  loading: false,
  error: null
})

const loadData = async () => {
  try {
    const [profileRes, projectsRes, researchRes, postsRes, animeRes, settingsRes] = await Promise.all([
      fetch('/data/profile.json'),
      fetch('/data/projects.json'),
      fetch('/data/research.json'),
      fetch('/data/posts.json'),
      fetch('/data/anime.json'),
      fetch('/data/settings.json')
    ])

    const [profile, projects, research, posts, anime, settings] = await Promise.all([
      profileRes.json(),
      projectsRes.json(),
      researchRes.json(),
      postsRes.json(),
      animeRes.json(),
      settingsRes.json()
    ])

    return toState({ profile, projects, research, posts, anime, settings })
  } catch (error) {
    console.error('Error loading data:', error)
    // Provide fallback data
    return {
      profile: {
        personal: {
          name: "Your Name",
          title: "Waterloo CS 1A Student",
          description: "Passionate computer science student at the University of Waterloo, exploring the intersection of technology and innovation.",
          avatar: {
            initials: "YN",
            image: null
          },
          socialLinks: [
            { name: "GitHub", url: "https://github.com/yourusername" },
            { name: "LinkedIn", url: "https://linkedin.com/in/yourusername" },
            { name: "X", url: "https://x.com/yourusername" },
            { name: "Codeforces", url: "https://codeforces.com/profile/yourusername" }
          ]
        }
      },
      settings: {
        theme: {
          colors: {
            primary: "#87ceeb",
            accent: "#5fb3d4",
            background: "#1a1a1a",
            surface: "#2a2a2a",
            text: {
              primary: "#ffffff",
              secondary: "#cccccc",
              muted: "#999999"
            },
            border: "#404040"
          }
        },
        sections: [
          { id: "about", name: "About", enabled: true, order: 1, component: "AboutSection" },
          { id: "posts", name: "Writing", enabled: true, order: 2, component: "PostsSection" },
          { id: "projects", name: "Projects", enabled: true, order: 3, component: "ProjectsSection" },
          { id: "research", name: "Research", enabled: false, order: 4, component: "ResearchSection" },
          { id: "contact", name: "Contact", enabled: true, order: 5, component: "ContactSection" },
          { id: "anime", name: "Image Gallery", enabled: false, order: 6, component: "AnimeSection" }
        ],
        layout: {
          sidebar: {
            defaultWidth: 580,
            minWidth: 300,
            maxWidth: 800,
            collapsedWidth: 50
          },
          animations: {
            enabled: true,
            shootingStars: true,
            initialLoadAnimation: true
          }
        }
      },
      projects: [
        {
          id: "project-one",
          title: "Personal Portfolio Website",
          description: "Modern React-based portfolio with smooth navigation, posts functionality, and responsive dark theme design.",
          image: "/images/project1.svg",
          links: {
            github: "https://github.com/yourusername/portfolio",
            live: "https://yourportfolio.com",
            devpost: null
          }
        },
        {
          id: "project-two",
          title: "Task Management API",
          description: "RESTful API with Python Flask featuring user authentication, SQLite integration, and comprehensive documentation.",
          image: "/images/project2.svg",
          links: {
            github: "https://github.com/yourusername/task-api",
            live: null,
            devpost: "https://devpost.com/software/task-manager"
          }
        },
        {
          id: "project-three",
          title: "E-commerce Platform",
          description: "Full-stack solution with Java Spring Boot, featuring product catalog, shopping cart, and admin dashboard.",
          image: "/images/project3.svg",
          links: {
            github: "https://github.com/yourusername/ecommerce",
            live: "https://demo-ecommerce.com",
            devpost: "https://devpost.com/software/ecommerce-platform"
          }
        }
      ],
      research: null,
      posts: [
        {
          id: "first-post-2024",
          title: "My First Post",
          date: "2024-01-15",
          excerpt: "This is my first post where I share my thoughts on starting my journey in computer science.",
          tags: ["personal", "cs", "waterloo"],
          content: "# My First Post\n\nWelcome to my posts!"
        },
        {
          id: "learning-react-2024",
          title: "Learning React: My Experience",
          date: "2024-02-01",
          excerpt: "Sharing my experience learning React and building my first personal website.",
          tags: ["react", "javascript", "web-development"],
          content: "# Learning React: My Experience\n\nReact has been exciting to learn!"
        }
      ],
      anime: [
        {
          id: 1,
          name: "进击的巨人",
          image: "/images/anime/attack-on-titan.jpg",
          rating: 9.5,
          status: "已完结",
          genre: ["动作", "剧情", "奇幻"],
          year: 2013,
          description: "人类与巨人的生存之战，充满震撼的史诗级作品"
        },
        {
          id: 2,
          name: "鬼灭之刃",
          image: "/images/anime/demon-slayer.jpg",
          rating: 9.2,
          status: "连载中",
          genre: ["动作", "超自然", "历史"],
          year: 2019,
          description: "炭治郎为了拯救妹妹而踏上的鬼杀之路"
        }
      ],
      loading: false,
      error: error.message
    }
  }
}

export const useData = () => {
  const [data, setData] = useState(() => {
    siteData ??= readEmbeddedData()
    return siteData ? toState(siteData) : EMPTY_DATA
  })

  useEffect(() => {
    if (!data.loading) return
    let cancelled = false
    pendingLoad ??= loadData()
    pendingLoad.then(loaded => {
      if (!cancelled) setData(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [data.loading])

  return data
}
