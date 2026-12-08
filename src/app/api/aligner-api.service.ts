import { inject, Injectable } from '@angular/core';
import { FETCH_API } from '@ngx-templates/shared/fetch';

import { environment } from '../../environments/environment';
import { AuthService } from '../firebase/auth.service';
import { AlignmentResult, AlignRequest } from '../translation-output/alignment.model';

export interface TranslateResult {
  target: string;
  translated_by: NonNullable<AlignmentResult['translated_by']>;
}

@Injectable({ providedIn: 'root' })
export class AlignerApi {
  private _fetch = inject(FETCH_API);
  private _auth = inject(AuthService);

  /**
   * Machine-translate a source text.
   *
   * @param request Source text and the language codes to translate between
   * @returns The translation and the provider that made it
   */
  translate(request: Omit<AlignRequest, 'target'>): Promise<TranslateResult> {
    return this._post('translate', request);
  }

  /**
   * Align a source text with its translation and annotate each word.
   *
   * @param request Source/translation texts and their language codes
   * @returns Per-word annotations for both sides
   */
  align(request: AlignRequest): Promise<AlignmentResult> {
    return this._post('align', request);
  }

  private async _post<T>(endpoint: string, body: object): Promise<T> {
    const token = await this._auth.idToken();
    const response = await this._fetch(`${environment.apiBaseUrl}/api/${endpoint}`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const json = await response.json();

    if (!response.ok) {
      throw new Error(json.detail || JSON.stringify(json));
    }

    return json;
  }
}
