import { Injectable, inject } from '@angular/core';
import { mediaUrl } from './mappers';
import { SupabaseService } from './supabase/supabase.service';

export interface LookSlide { id: string; title: string; link: string; path: string; url: string; sortOrder: number; active: boolean; }

interface LookRow { id: string; title: string | null; link: string | null; storage_path: string; sort_order: number; is_active: boolean; }

export const MAX_LOOK_SLIDES = 50;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 1400;   // photos are shrunk before upload so the site stays fast

@Injectable({ providedIn: 'root' })
export class LookService {
    private readonly supabase = inject(SupabaseService);

    private get db() {
        const c = this.supabase.client;
        if (!c) throw new Error('Supabase is not configured.');
        return c;
    }

    async list(includeHidden = false): Promise<LookSlide[]> {
        let query = this.db.from('look_slides').select('*').order('sort_order').order('created_at');
        if (!includeHidden) query = query.eq('is_active', true);
        const { data, error } = await query;
        if (error) throw error;
        return (data as LookRow[]).map(r => ({
            id: r.id, title: r.title ?? '', link: r.link ?? '', path: r.storage_path, url: mediaUrl(r.storage_path),
            sortOrder: r.sort_order, active: r.is_active
        }));
    }

    /** Shrinks the photo (max 1400px, WEBP) and uploads it, then creates the slide. */
    async addPhoto(file: File, sortOrder: number): Promise<void> {
        if (!ALLOWED.includes(file.type)) throw new Error(`“${file.name}” is not a JPG, PNG, WEBP or AVIF image.`);
        if (file.size > MAX_INPUT_BYTES) throw new Error(`“${file.name}” is bigger than 25 MB.`);
        const { blob, ext, type } = await this.shrink(file);
        const path = `looks/${crypto.randomUUID()}.${ext}`;
        const up = await this.db.storage.from('aruva-media').upload(path, blob, { upsert: false, contentType: type, cacheControl: '31536000' });
        if (up.error) throw up.error;
        const ins = await this.db.from('look_slides').insert({ storage_path: path, sort_order: sortOrder, is_active: true });
        if (ins.error) {
            await this.db.storage.from('aruva-media').remove([path]);
            throw ins.error;
        }
    }

    async update(id: string, patch: { title?: string | null; link?: string | null; is_active?: boolean; sort_order?: number }): Promise<void> {
        const { error } = await this.db.from('look_slides').update(patch).eq('id', id);
        if (error) throw error;
    }

    async remove(slide: LookSlide): Promise<void> {
        const { error } = await this.db.from('look_slides').delete().eq('id', slide.id);
        if (error) throw error;
        if (!/^https?:\/\//i.test(slide.path)) await this.db.storage.from('aruva-media').remove([slide.path]);
    }

    private async shrink(file: File): Promise<{ blob: Blob; ext: string; type: string }> {
        try {
            const bitmap = await createImageBitmap(file);
            const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
            const w = Math.max(1, Math.round(bitmap.width * scale));
            const h = Math.max(1, Math.round(bitmap.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('no canvas');
            ctx.drawImage(bitmap, 0, 0, w, h);
            bitmap.close();
            const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
            if (blob && blob.type === 'image/webp') return { blob, ext: 'webp', type: 'image/webp' };
        } catch { /* fall back to the original file */ }
        const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
        return { blob: file, ext, type: file.type };
    }
}