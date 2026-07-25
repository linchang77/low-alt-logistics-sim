import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/scenario-config',
  },
  {
    path: '/scenario-config',
    name: 'ScenarioConfig',
    component: () => import('@pages/ScenarioConfig/index.vue'),
    meta: { title: '场景配置', icon: 'MapLocation' },
  },
  {
    path: '/simulation-console',
    name: 'SimulationConsole',
    component: () => import('@pages/SimulationConsole/index.vue'),
    meta: { title: '仿真控制台', icon: 'Monitor' },
  },
  {
    path: '/order-management',
    name: 'OrderManagement',
    component: () => import('@pages/OrderManagement/index.vue'),
    meta: { title: '订单管理', icon: 'Document' },
  },
  {
    path: '/vehicle-management',
    name: 'VehicleManagement',
    component: () => import('@pages/VehicleManagement/index.vue'),
    meta: { title: '运力管理', icon: 'Van' },
  },
  {
    path: '/algorithm-experiment',
    name: 'AlgorithmExperiment',
    component: () => import('@pages/AlgorithmExperiment/index.vue'),
    meta: { title: '算法实验', icon: 'DataAnalysis' },
  },
  {
    path: '/result-replay',
    name: 'ResultReplay',
    component: () => import('@pages/ResultReplay/index.vue'),
    meta: { title: '结果回放', icon: 'VideoPlay' },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
