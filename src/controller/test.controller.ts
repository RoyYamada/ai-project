// src/controller/test.controller.ts
import { Controller, Get, Inject } from '@midwayjs/core';
import { DocumentService } from '../service/document.service';

@Controller('/test')
export class TestController {
  @Inject()
  documentService: DocumentService;

  @Get('/sync')
  async syncReminders() {
    try {
      const count = await this.documentService.syncRemindersToDocuments();
      return { success: true, message: `成功同步 ${count} 条reminder记录到documents表` };
    } catch (error) {
      return { success: false, message: `同步失败: ${error.message}` };
    }
  }
}