import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreService } from '../../core/store.service';

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './cart.component.html'
})
export class CartComponent {
  constructor(public store: StoreService) {}
  get shipping(): number { return this.store.shippingFor(this.store.cartSubtotal()); }
  get total(): number { return this.store.cartSubtotal() + this.shipping; }
  get freeShippingGap(): number { return Math.max(0, this.store.settings().freeShippingThreshold - this.store.cartSubtotal()); }
}
