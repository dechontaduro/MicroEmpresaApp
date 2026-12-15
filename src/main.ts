import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './core/router'
import { vuetify } from './core/plugins/vuetify'
import './core/estilos/impresion.css'

createApp(App).use(createPinia()).use(router).use(vuetify).mount('#app')
