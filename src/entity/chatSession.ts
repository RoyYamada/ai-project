import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('chat_sessions')
export class ChatSession {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id?: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId?: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 160 })
  threadId?: string;

  @Column({ type: 'varchar', length: 100, default: '新会话' })
  title?: string;

  @Column({ type: 'smallint', default: 1 })
  status?: number;

  @Column({ type: 'json', nullable: true })
  tags?: string[] | null;

  @Column({ type: 'json', nullable: true })
  metadata?: any;

  @Column({ type: 'timestamp', nullable: true })
  lastMessageAt?: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt?: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt?: Date;
}