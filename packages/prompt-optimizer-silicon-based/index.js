import { createOptimizer, route } from './host/optimizer.js'

export const inject = ['connection', 'llm']

export function apply(ctx) {
  const optimize = createOptimizer(ctx)
  ctx.effect(() => ctx.connection.fetch.register(route(optimize)), 'prompt optimizer: model API')
}
