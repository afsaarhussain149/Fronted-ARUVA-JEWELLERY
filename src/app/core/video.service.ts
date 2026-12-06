import { Injectable, inject } from '@angular/core';
import { mediaUrl } from './mappers';
import { SupabaseService } from './supabase/supabase.service';

export interface HomeVideo { id: string; title: string; path: string; url: string; sortOrder: number; active: boolean; }

interface VideoRow { id: string; title: string | null; storage_path: string; sort_order: number; is_active: boolean; }

export const MAX_HOME_VIDEOS = 10;
const MAX_BYTES = 50 * 1024 * 1024;
const TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

@Injectable({ providedIn: 'root' })
export class VideoService {
    private readonly supabase = inject(SupabaseService);

    private get db() {
        const c = this.supabase.client;
        if (!c) throw new Error('Supabase is not configured.');
        return c;
    }

    /** Storefront: only visible videos. Admin: pass true to also get hidden ones. */
    async list(includeHidden = false): Promise<HomeVideo[]> {
        let query = this.db.from('home_videos').select('*').order('sort_order').order('created_at');
        if (!includeHidden) query = query.eq('is_active', true);
        const { data, error } = await query;
        if (error) throw error;
        return (data as VideoRow[]).map(r => ({
            id: r.id, title: r.title ?? '', path: r.storage_path, url: mediaUrl(r.storage_path),
            sortOrder: r.sort_order, active: r.is_active
        }));
    }

    async add(file: File, title: string, sortOrder: number): Promise<void> {
        const ext = TYPES[file.type];
        if (!ext) throw new Error('Please choose an MP4, WEBM or MOV video.');
        if (file.size > MAX_BYTES) throw new Error('Video must be 50 MB or smaller.');
        const path = `videos/${crypto.randomUUID()}.${ext}`;
        const up = await this.db.storage.from('aruva-media').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });
        if (up.error) throw up.error;
        const ins = await this.db.from('home_videos').insert({ title: title.trim() || null, storage_path: path, sort_order: sortOrder, is_active: true });
        if (ins.error) {
            await this.db.storage.from('aruva-media').remove([path]);
            throw ins.error;
        }
    }

    async setActive(id: string, active: boolean): Promise<void> {
        const { error } = await this.db.from('home_videos').update({ is_active: active }).eq('id', id);
        if (error) throw error;
    }

    async remove(video: HomeVideo): Promise<void> {
        const { error } = await this.db.from('home_videos').delete().eq('id', video.id);
        if (error) throw error;
        if (!/^https?:\/\//i.test(video.path)) await this.db.storage.from('aruva-media').remove([video.path]);
    }
}