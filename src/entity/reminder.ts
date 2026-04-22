import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('reminder')
export class Reminder {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id?: string;

  @Column({ type: 'varchar', length: 64 })
  template_id?: string;

  @Column({ type: 'varchar', length: 64 })
  vaccination_id?: string;

  @Column({ type: 'date' })
  reminder_date?: Date;

  @Column({ type: 'text' })
  reminder_thing?: string;

  @Column({ type: 'text', nullable: true })
  location?: string;

  @Column({ type: 'text', nullable: true })
  target_name?: string;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn({ type: 'timestamp' })
  created_at?: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at?: Date;
}
