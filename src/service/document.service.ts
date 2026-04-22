import { Provide, Scope, ScopeEnum, Init, Destroy, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/orm';
import { Repository } from 'typeorm';
import { Document } from '../entity/document';
import { Reminder } from '../entity/reminder';
import { v4 as uuidv4 } from 'uuid';
import { DeepSeekAgentService } from './deepSeekAgent.service';

@Provide()
@Scope(ScopeEnum.Request, { allowDowngrade: true })
export class DocumentService {
  @InjectEntityModel(Document)
  private documentRepository: Repository<Document>;
  @InjectEntityModel(Reminder)
  private reminderRepository: Repository<Reminder>;

  @Inject()
  private deepSeekAgentService: DeepSeekAgentService;

  private extractor: any = null;  // 缓存 pipeline 实例
  private syncInterval: NodeJS.Timeout | null = null;

  /**
   * 获取特征提取器
   * @returns 特征提取器实例
   */
  private async getExtractor() {
    if (!this.extractor) {
      const { pipeline, env } = await import('@xenova/transformers');
      env.localModelPath = 'F:/BBB/Admin/NEST/shangcheng';
      env.allowRemoteModels = false;
      this.extractor = await pipeline('feature-extraction', 'all-MiniLM-L6-v2', {
        quantized: false,
      });
    }
    return this.extractor;
  }

  /**
   * 生成文档的向量表示
   * @param content 文档内容
   * @returns 向量表示
   */
  async generateVector(content: string): Promise<number[]> {
    const extractor = await this.getExtractor();
    // 生成向量
    const embeddings = await extractor(content, { pooling: 'mean', normalize: true });
    return embeddings.tolist();
  }

  /**
   * 存储文档到数据库
   * @param content 文档内容
   * @param type 文档类型
   * @param metadata 元数据
   * @returns 存储的文档
   */
  async storeDocument(content: string, type: string, metadata?: any): Promise<Document> {
    const vector = await this.generateVector(content);
    const document = new Document();
    document.id = uuidv4();
    document.content = content;
    document.vector = vector;
    document.type = type;
    document.metadata = metadata;
    const saved = await this.documentRepository.save(document);
    
    // 同步到 DeepSeekAgentService 的内存向量库
    try {
      await this.deepSeekAgentService.addDocumentToVectorStore(content, metadata);
    } catch (error) {
      console.warn('同步文档到内存向量库失败:', error.message);
    }
    
    return saved;
  }

  /**
   * 搜索相关文档
   * @param query 查询字符串
   * @param type 文档类型（可选）
   * @param limit 返回数量限制
   * @returns 搜索结果
   */
  async searchDocuments(query: string, type?: string, limit: number = 5): Promise<Document[]> {
    // 这里应该使用实际的向量搜索方法
    // 暂时使用简单的匹配
    const queryBuilder = this.documentRepository.createQueryBuilder('document');
    
    if (type) {
      queryBuilder.where('document.type = :type', { type });
    }
    
    // 按内容包含查询字符串排序
    queryBuilder.orderBy('document.content LIKE :query', 'DESC')
      .setParameter('query', `%${query}%`)
      .limit(limit);
    
    return await queryBuilder.getMany();
  }

  /**
   * 根据ID获取文档
   * @param id 文档ID
   * @returns 文档
   */
  async getDocumentById(id: string): Promise<Document | null> {
    return await this.documentRepository.findOneBy({ id });
  }

  /**
   * 更新文档
   * @param id 文档ID
   * @param updates 更新内容
   * @returns 更新后的文档
   */
  async updateDocument(id: string, updates: Partial<Document>): Promise<Document | null> {
    const document = await this.getDocumentById(id);
    if (!document) {
      return null;
    }
    
    if (updates.content) {
      document.content = updates.content;
      document.vector = await this.generateVector(updates.content);
    }
    
    if (updates.type) {
      document.type = updates.type;
    }
    
    if (updates.metadata) {
      document.metadata = updates.metadata;
    }
    
    return await this.documentRepository.save(document);
  }

  /**
   * 删除文档
   * @param id 文档ID
   * @returns 是否删除成功
   */
  async deleteDocument(id: string): Promise<boolean> {
    const result = await this.documentRepository.delete(id);
    return result.affected > 0;
  }

  /**
   * 同步reminder表数据到documents表
   * @returns 同步的记录数
   */
  async syncRemindersToDocuments(): Promise<number> {
    try {
      // 读取所有reminder记录
      const reminders = await this.reminderRepository.find();
      let count = 0;
      
      // 遍历reminder记录，转换为document并存储
      for (const reminder of reminders) {
        // 检查是否已经同步过
        const existing = await this.documentRepository.findOne({
          where: {
            metadata: {
              reminderId: reminder.id
            }
          }
        });

        if (!existing) {
          // 格式化日期，如果是字符串则直接使用，如果是 Date 对象则转为 ISO 字符串并截取日期部分
          let dateStr = '';
          if (reminder.reminder_date) {
            if (typeof reminder.reminder_date === 'string') {
              dateStr = reminder.reminder_date;
            } else if (reminder.reminder_date instanceof Date) {
              dateStr = reminder.reminder_date.toISOString().split('T')[0];
            } else {
              dateStr = String(reminder.reminder_date);
            }
          }

          // 构建文档内容
          const content = `提醒：${reminder.reminder_thing || ''}
日期：${dateStr}
地点：${reminder.location || ''}
目标：${reminder.target_name || ''}
备注：${reminder.notes || ''}`;

          // 构建元数据
          const metadata = {
            reminderId: reminder.id,
            templateId: reminder.template_id,
            vaccinationId: reminder.vaccination_id,
            reminderDate: dateStr,
            location: reminder.location,
            targetName: reminder.target_name,
            notes: reminder.notes
          };

          // 存储到documents表
          await this.storeDocument(content, 'reminder', metadata);
          count++;
        }
      }

      return count;
    } catch (error) {
      console.error('同步reminder数据失败:', error);
      return 0;
    }
  }

  @Init()
  async init() {
    // 初始化时执行一次同步
    try {
      const count = await this.syncRemindersToDocuments();
      console.log(`成功同步 ${count} 条reminder记录到documents表`);
    } catch (error) {
      console.error('初始化同步reminder数据失败:', error);
    }

    // 设置定时任务，每小时同步一次
    this.syncInterval = setInterval(async () => {
      try {
        const count = await this.syncRemindersToDocuments();
        console.log(`定时同步：成功同步 ${count} 条reminder记录到documents表`);
      } catch (error) {
        console.error('定时同步reminder数据失败:', error);
      }
    }, 60 * 60 * 1000); // 每小时执行一次
  }

  @Destroy()
  async destroy() {
    // 清理定时任务
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }
  }
}
