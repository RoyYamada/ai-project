import { MidwayConfig } from '@midwayjs/core';
import * as path from 'path';
const jdbc = process.env.SPRING_DATASOURCE_URL || '';
const u = jdbc.startsWith('jdbc:') ? jdbc.replace(/^jdbc:/, '') : jdbc;
let ormConfig: any = undefined;
try {
  if (u) {
    const url = new URL(u);
    const host = url.hostname;
    const port = Number(url.port || 5432);
    const database = url.pathname.replace(/^\//, '') || 'postgres';
    const username = process.env.SPRING_DATASOURCE_USERNAME || '';
    const password = process.env.SPRING_DATASOURCE_PASSWORD || '';
    ormConfig = {
      type: 'postgres',
      host,
      port,
      username,
      password,
      database,
      charset: 'utf8',
      synchronize: false,
      logging: false,
      entities: ['dist/entity/*{.js,.ts}'],
      poolSize: 10,
      connectTimeout: 30000,
      ssl: true,
      extra: { ssl: { rejectUnauthorized: false } },
    };
  }
} catch {}

export default {
  // use for cookie sign key, should change to your own and keep security
  keys: '1762941670751_1717',
  koa: {
    port: 7001,
    // 启用body解析中间件，支持JSON和表单数据
    bodyParser: {
      enableTypes: ['json', 'form'],
      jsonLimit: '10mb',
      formLimit: '10mb',
    },
  },
  // 文件上传配置
  multipart: {
    // 支持的文件类型
    whitelist: ['.jpg', '.jpeg', '.png', '.gif', '.bmp'],
    // 文件大小限制（字节）
    fileSize: '10mb',
    // 上传的临时目录
    tmpdir: path.join(process.cwd(), 'tmp', 'uploads'),
    // 上传文件的默认保存路径
    dest: path.join(process.cwd(), 'public', 'uploads'),
    // 是否自动创建目录
    autoCreateDir: true,
    // 单个请求最大文件数量
    files: 10,
  },
  // 登录相关配置
  auth: {
    // 模拟的token密钥，实际项目中应该使用复杂的随机密钥
    secret: 'your-secret-key-for-jwt',
    // token过期时间（毫秒）
    expiresIn: 7 * 24 * 60 * 60 * 1000, // 7天
  },
  orm: ormConfig,
  // 搜索API配置
  search: {
    // 或者使用DuckDuckGo API (不需要API密钥)
    duckduckgo: {
      endpoint: 'https://api.duckduckgo.com',
    },
    // 默认搜索引擎
    defaultEngine: 'bocha',
    // 搜索结果数量限制
    maxResults: 5,
    // 博查搜索配置
    bocha: {
      endpoint: 'https://api.bocha.cn/v1/web-search',
      apiKey: process.env.BOCHA_API_KEY || '',
      freshness: 'noLimit',
      summary: false,
      count: 5,
    },
    // 内部搜索配置
    internal: {
      baseUrl: '', // 内部搜索基地址
      maxResults: 5,
      timeoutMs: 3000,
    },
  },
} as MidwayConfig;