import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  { path: '/', name: 'home', component: () => import('./views/Home.vue') },
  { path: '/hospitals', name: 'list', component: () => import('./views/List.vue') },
  { path: '/hospital/:id', name: 'detail', component: () => import('./views/Detail.vue'), props: true },
  { path: '/map', name: 'map', component: () => import('./views/Map.vue') },
  { path: '/tenders', name: 'tenders', component: () => import('./views/Tenders.vue') },
  { path: '/cities', name: 'cities', component: () => import('./views/Cities.vue') },
  { path: '/pipeline', name: 'pipeline', component: () => import('./views/Pipeline.vue') },
  { path: '/expiry', name: 'expiry', component: () => import('./views/Expiry.vue') },
  { path: '/about', name: 'about', component: () => import('./views/About.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

export default createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  }
})
