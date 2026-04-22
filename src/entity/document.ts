import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('documents')
export class Document {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id?: string;

  @Column({ type: 'text' })
  content?: string;

  @Column({ type: 'json', nullable: true })
  vector?: number[] | null;

  @Index()
  @Column({ type: 'varchar', length: 50 })
  type?: string; // 文档类型，如'reminder'

  @Column({ type: 'json', nullable: true })
  metadata?: any; // 存储相关元数据

  @CreateDateColumn({ type: 'timestamp' })
  createdAt?: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt?: Date;
}
