"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const path = __importStar(require("path"));
const jdbc = process.env.SPRING_DATASOURCE_URL || '';
const u = jdbc.startsWith('jdbc:') ? jdbc.replace(/^jdbc:/, '') : jdbc;
let ormConfig = undefined;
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
}
catch (_a) { }
exports.default = {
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
            baseUrl: '',
            maxResults: 5,
            timeoutMs: 3000,
        },
    },
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlnLmRlZmF1bHQuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvY29uZmlnL2NvbmZpZy5kZWZhdWx0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFDQSwyQ0FBNkI7QUFDN0IsTUFBTSxJQUFJLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxxQkFBcUIsSUFBSSxFQUFFLENBQUM7QUFDckQsTUFBTSxDQUFDLEdBQUcsSUFBSSxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsRUFBRSxDQUFDLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQztBQUN2RSxJQUFJLFNBQVMsR0FBUSxTQUFTLENBQUM7QUFDL0IsSUFBSTtJQUNGLElBQUksQ0FBQyxFQUFFO1FBQ0wsTUFBTSxHQUFHLEdBQUcsSUFBSSxHQUFHLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDdkIsTUFBTSxJQUFJLEdBQUcsR0FBRyxDQUFDLFFBQVEsQ0FBQztRQUMxQixNQUFNLElBQUksR0FBRyxNQUFNLENBQUMsR0FBRyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsQ0FBQztRQUN0QyxNQUFNLFFBQVEsR0FBRyxHQUFHLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLElBQUksVUFBVSxDQUFDO1FBQy9ELE1BQU0sUUFBUSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsMEJBQTBCLElBQUksRUFBRSxDQUFDO1FBQzlELE1BQU0sUUFBUSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsMEJBQTBCLElBQUksRUFBRSxDQUFDO1FBQzlELFNBQVMsR0FBRztZQUNWLElBQUksRUFBRSxVQUFVO1lBQ2hCLElBQUk7WUFDSixJQUFJO1lBQ0osUUFBUTtZQUNSLFFBQVE7WUFDUixRQUFRO1lBQ1IsT0FBTyxFQUFFLE1BQU07WUFDZixXQUFXLEVBQUUsS0FBSztZQUNsQixPQUFPLEVBQUUsS0FBSztZQUNkLFFBQVEsRUFBRSxDQUFDLHdCQUF3QixDQUFDO1lBQ3BDLFFBQVEsRUFBRSxFQUFFO1lBQ1osY0FBYyxFQUFFLEtBQUs7WUFDckIsR0FBRyxFQUFFLElBQUk7WUFDVCxLQUFLLEVBQUUsRUFBRSxHQUFHLEVBQUUsRUFBRSxrQkFBa0IsRUFBRSxLQUFLLEVBQUUsRUFBRTtTQUM5QyxDQUFDO0tBQ0g7Q0FDRjtBQUFDLFdBQU0sR0FBRTtBQUVWLGtCQUFlO0lBQ2IsdUVBQXVFO0lBQ3ZFLElBQUksRUFBRSxvQkFBb0I7SUFDMUIsR0FBRyxFQUFFO1FBQ0gsSUFBSSxFQUFFLElBQUk7UUFDViwwQkFBMEI7UUFDMUIsVUFBVSxFQUFFO1lBQ1YsV0FBVyxFQUFFLENBQUMsTUFBTSxFQUFFLE1BQU0sQ0FBQztZQUM3QixTQUFTLEVBQUUsTUFBTTtZQUNqQixTQUFTLEVBQUUsTUFBTTtTQUNsQjtLQUNGO0lBQ0QsU0FBUztJQUNULFNBQVMsRUFBRTtRQUNULFVBQVU7UUFDVixTQUFTLEVBQUUsQ0FBQyxNQUFNLEVBQUUsT0FBTyxFQUFFLE1BQU0sRUFBRSxNQUFNLEVBQUUsTUFBTSxDQUFDO1FBQ3BELGFBQWE7UUFDYixRQUFRLEVBQUUsTUFBTTtRQUNoQixVQUFVO1FBQ1YsTUFBTSxFQUFFLElBQUksQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxTQUFTLENBQUM7UUFDbEQsY0FBYztRQUNkLElBQUksRUFBRSxJQUFJLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxHQUFHLEVBQUUsRUFBRSxRQUFRLEVBQUUsU0FBUyxDQUFDO1FBQ25ELFdBQVc7UUFDWCxhQUFhLEVBQUUsSUFBSTtRQUNuQixhQUFhO1FBQ2IsS0FBSyxFQUFFLEVBQUU7S0FDVjtJQUNELFNBQVM7SUFDVCxJQUFJLEVBQUU7UUFDSiw4QkFBOEI7UUFDOUIsTUFBTSxFQUFFLHlCQUF5QjtRQUNqQyxnQkFBZ0I7UUFDaEIsU0FBUyxFQUFFLENBQUMsR0FBRyxFQUFFLEdBQUcsRUFBRSxHQUFHLEVBQUUsR0FBRyxJQUFJLEVBQUUsS0FBSztLQUMxQztJQUNELEdBQUcsRUFBRSxTQUFTO0lBQ2QsVUFBVTtJQUNWLE1BQU0sRUFBRTtRQUNOLGdDQUFnQztRQUNoQyxVQUFVLEVBQUU7WUFDVixRQUFRLEVBQUUsNEJBQTRCO1NBQ3ZDO1FBQ0QsU0FBUztRQUNULGFBQWEsRUFBRSxPQUFPO1FBQ3RCLFdBQVc7UUFDWCxVQUFVLEVBQUUsQ0FBQztRQUNiLFNBQVM7UUFDVCxLQUFLLEVBQUU7WUFDTCxRQUFRLEVBQUUsb0NBQW9DO1lBQzlDLE1BQU0sRUFBRSxPQUFPLENBQUMsR0FBRyxDQUFDLGFBQWEsSUFBSSxFQUFFO1lBQ3ZDLFNBQVMsRUFBRSxTQUFTO1lBQ3BCLE9BQU8sRUFBRSxLQUFLO1lBQ2QsS0FBSyxFQUFFLENBQUM7U0FDVDtRQUNELFNBQVM7UUFDVCxRQUFRLEVBQUU7WUFDUixPQUFPLEVBQUUsRUFBRTtZQUNYLFVBQVUsRUFBRSxDQUFDO1lBQ2IsU0FBUyxFQUFFLElBQUk7U0FDaEI7S0FDRjtDQUNjLENBQUMifQ==