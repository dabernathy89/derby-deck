import { createApp } from 'vue'
import PrimeVue from 'primevue/config'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import Home from './views/Home.vue'
import EventView from './views/EventView.vue'
import './style.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/family/:storeId/:raceId', component: () => import('./views/FamilyView.vue'), props: true, meta: { spectator:true } },
    { path: '/display/:storeId', component: () => import('./views/DisplayScreen.vue'), props: true, meta: { spectator:true } },
    { path: '/events/:storeId/:section?', component: EventView, props: route => ({ storeId: route.params.storeId }) },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
createApp(App).use(PrimeVue, { unstyled: true }).use(router).mount('#app')
