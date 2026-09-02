// Registers the GSAP ScrollTrigger plugin. Always import GSAP from here, not from the package.
// 注册 GSAP 的 ScrollTrigger 插件。要用 GSAP 请从这里引入，不要直接从包引入。
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export { gsap, ScrollTrigger }
