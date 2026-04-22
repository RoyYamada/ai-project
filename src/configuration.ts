import { Configuration, App, Inject } from '@midwayjs/core';
import * as koa from '@midwayjs/koa';
import * as validate from '@midwayjs/validate';
import * as info from '@midwayjs/info';
import * as orm from '@midwayjs/orm';
import * as upload from '@midwayjs/upload';

import { join } from 'path';
import { DeepSeekAgentService } from './service/deepSeekAgent.service';
@Configuration({
  imports: [
    koa,
    validate,
    orm,
    upload,
    {
      component: info,
      enabledEnvironment: ['local'],
    },
  ],
  importConfigs: [join(__dirname, './config')],
})
export class MainConfiguration {
  @App('koa')
  app: koa.Application;
  
  @Inject()
  deepSeekAgentService: DeepSeekAgentService;

  async onReady() {
    // 初始化 DeepSeekAgentService
    try {
      await this.deepSeekAgentService.init();
      console.log('DeepSeekAgentService initialized successfully in onReady');
    } catch (error) {
      console.error('Failed to initialize DeepSeekAgentService in onReady:', error);
    }

    // 自定义CORS中间件，解决跨域问题
    this.app.use(async (ctx: any, next: any) => {
      // 设置CORS头部
      ctx.set('Access-Control-Allow-Origin', '*');
      ctx.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      ctx.set("Access-Control-Allow-Headers","Content-Type,Authorization");
      ctx.set('Access-Control-Expose-Headers', 'Content-Length, Authorization');
      ctx.set('Access-Control-Allow-Credentials', 'true');
      // 处理预检请求
      if(ctx.method=="OPTIONS"){
        ctx.status=200;
        return;
      }

      // 继续处理请求
      await next();
    });
  }
}